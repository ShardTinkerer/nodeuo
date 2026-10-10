import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

// Offline, read-only reconstruction of the reported Trinsic viewport. Uses
// real streamed map/art and the normal GameScene without a server connection.
const output = resolve(process.env.WORLD_AUDIT_OUTPUT || '.profiles/world-render');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.WORLD_AUDIT_BROWSER ? { channel: process.env.WORLD_AUDIT_BROWSER } : {}), args: [
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
] });
try {
  const page = await browser.newPage({ viewport: { width: Number(process.env.WORLD_AUDIT_WIDTH) || 2048,
    height: Number(process.env.WORLD_AUDIT_HEIGHT) || 900 } });
  // Hundreds of standalone GFX images otherwise exhaust the browser's
  // default 250-entry resource buffer before lazy scene modules arrive.
  // Losing their HMR URLs would import duplicate singleton registries.
  await page.addInitScript(() => performance.setResourceTimingBufferSize(20_000));
  const errors = [];
  const failedImages = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.url().includes('/assets/gfxv2/') && (response.status() >= 400
      || response.headers()['content-type']?.includes('text/html')))
      failedImages.push({ url: response.url(), status: response.status(), type: response.headers()['content-type'] });
  });
  page.on('console', (message) => { if (message.text().includes('[npc-dialog]')) console.log(message.text()); });
  if (process.env.WORLD_AUDIT_GFX_PREVIEW === '1') {
    // Test-only route: permit already-exported samples while the full build
    // continues. This never publishes a partial pack to the actual client.
    const partial = JSON.parse(await readFile(resolve('public/assets/gfxv2/build-status.json'), 'utf8'));
    await page.route('**/assets/gfxv2/index.json', (route) => route.fulfill({ json: { ...partial, complete: true } }));
  }
  if (process.env.WORLD_AUDIT_GFX_PREVIEW === 'ai4x') {
    // Isolated browser routes let us inspect finished 4x files before the full
    // pack is published. No catalog or metadata on disk is changed.
    const publicAssets = resolve('public/assets');
    const load = async (file) => JSON.parse(await readFile(resolve(publicAssets, file), 'utf8'));
    const partial = await load('gfxv2/ai4x/build-status.json');
    const previews = new Map();
    for (const kind of ['gump', 'land', 'static', 'texmap']) {
      const manifest = await load(`gfxv2/meta/${kind}.json`);
      for (const tile of Object.values(manifest.tiles)) Object.assign(tile, {
        file: tile.file.replace('gfxv2/hd/', 'gfxv2/ai4x/hd/'), scale: 4,
        pixelWidth: tile.w * 4, pixelHeight: tile.h * 4,
      });
      manifest.scale = 4;
      previews.set(partial.metadata[kind], JSON.stringify(manifest));
    }
    const mobileIndex = await load('gfxv2/meta/mobiles-index.json');
    for (const [group, row] of Object.entries(mobileIndex.shards)) {
      const shard = await load(row.file);
      for (const body of Object.values(shard.bodies)) for (const action of Object.values(body.actions))
        for (const frames of Object.values(action.dirs)) for (const frame of frames) if (frame) {
          frame.customFile = frame.customFile.replace('gfxv2/hd/', 'gfxv2/ai4x/hd/'); frame.customScale = 4;
        }
      const payload = JSON.stringify(shard), sha256 = createHash('sha256').update(payload).digest('hex');
      const file = `gfxv2/ai4x/meta/audit-mobiles-${group}-${sha256.slice(0, 16)}.json`;
      mobileIndex.shards[group] = { file, sha256, bytes: Buffer.byteLength(payload) };
      previews.set(file, payload);
    }
    mobileIndex.scale = 4;
    previews.set(partial.mobileIndex, JSON.stringify(mobileIndex));
    await page.route('**/assets/gfxv2/ai4x/meta/**', (route) => {
      const file = new URL(route.request().url()).pathname.replace('/assets/', '');
      const body = previews.get(file);
      return body ? route.fulfill({ contentType: 'application/json', body }) : route.abort();
    });
    await page.route('**/assets/gfxv2/index.json', (route) => route.fulfill({ json: { ...partial, complete: true } }));
  }
  const auditUrl = new URL(process.env.WORLD_AUDIT_URL || 'http://127.0.0.1:5173/?runtimeAudit=1');
  if (process.env.WORLD_AUDIT_GRAPHICS) auditUrl.searchParams.set('graphicsVersion', process.env.WORLD_AUDIT_GRAPHICS);
  await page.goto(auditUrl.href);
  await page.waitForFunction(() => !!globalThis.__uo?.gc, null, { timeout: 60_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: resolve(output, 'login.png') });
  await page.evaluate(async () => {
    // A running Vite server may timestamp dependencies after HMR. Import the
    // already-loaded URL to avoid measuring a second singleton instance.
    globalThis.__auditImport = (path) => import(performance.getEntriesByType('resource')
      .findLast((entry) => new URL(entry.name).pathname === path)?.name ?? path);
    const { gc, world, net } = globalThis.__uo;
    net.send = () => {};
    const player = world.ensureMobile(0xCA53);
    Object.assign(player, { name: 'Render audit', body: 0x190, x: 1845, y: 2748, z: 0, isPlayer: true });
    world.player = player;
    world.mapId = 1;
    world.lightLevel = 16;
    world.lastLightPacketAt = Date.now();
    await gc.prepareWorld();
    const { GameScene } = await globalThis.__auditImport('/src/scenes/game-scene.js');
    await gc.setScene(new GameScene(gc));
    const { profile } = await globalThis.__auditImport('/src/managers/profile-manager.js');
    profile.set('graphics.dynamicResolution', false);
    profile.set('ui.scale', 1);
    const renderer = gc.app.renderer;
    const render = renderer.render.bind(renderer);
    globalThis.__auditRenderMs = [];
    renderer.render = (...args) => {
      const start = performance.now();
      const screen = !args[0]?.target;
      try { return render(...args); }
      finally { if (screen) globalThis.__auditRenderMs.push(performance.now() - start); }
    };
  });
  if (process.env.WORLD_AUDIT_VIEW_W) await page.evaluate(({ width, height }) => {
    globalThis.__uo.camera.setUserSize(width, height);
    globalThis.__uo.gc.scene.resize(innerWidth, innerHeight);
  }, { width: Number(process.env.WORLD_AUDIT_VIEW_W), height: Number(process.env.WORLD_AUDIT_VIEW_H) || 752 });
  await page.waitForFunction(() => {
    const stats = globalThis.__uo.gc.scene._tiles.diagnosticsSnapshot();
    return stats.readyChunks > 0 && stats.queuedChunks === 0 && stats.activePopulates === 0 && stats.queuedItems === 0;
  }, null, { timeout: 90_000 });
  await page.waitForTimeout(1000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  const report = { generatedAt: new Date().toISOString(), scenario: 'Trinsic 1845,2748,0; real map; offline player',
    partialPackPreview: process.env.WORLD_AUDIT_GFX_PREVIEW || false, cases: {}, errors, failedImages };
  report.gpu = await page.evaluate(() => {
    const gl = globalThis.__uo.gc.app.renderer.gl;
    const extension = gl?.getExtension('WEBGL_debug_renderer_info');
    return extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : 'unavailable';
  });
  const cases = process.env.WORLD_AUDIT_CASES?.split(',') || ['normal', 'without-lighting', 'dense-lights'];
  report.pack = await page.evaluate(async () => {
    const { assets } = await globalThis.__auditImport('/src/assets/asset-manager.js');
    const index = await assets._gfxV2IndexPromise;
    return index ? { scale: index.scale, method: index.method, model: index.model,
      complete: index.complete, completedSprites: index.completedSprites, totalSprites: index.totalSprites,
      finishedAt: index.finishedAt } : null;
  });
  if (process.env.WORLD_AUDIT_EXPECT_SCALE) assert.equal(report.pack?.scale, Number(process.env.WORLD_AUDIT_EXPECT_SCALE));
  report.textureContracts = await page.evaluate(async () => {
    const { assets } = await globalThis.__auditImport('/src/assets/asset-manager.js');
    const describe = (texture) => texture && ({ width: texture.width, height: texture.height,
      pixelWidth: texture.source.pixelWidth, pixelHeight: texture.source.pixelHeight,
      density: texture.source.resolution, file: texture._uoGfxV2File });
    const mobile = await assets.mobileFrameTexture(400, 4, 0, 0);
    return { body: describe(await assets.gumpTexture(12)), chest: describe(await assets.staticTexture(0x0e42)),
      mobile: { ...describe(mobile?.texture), cx: mobile?.cx, cy: mobile?.cy, w: mobile?.w, h: mobile?.h } };
  });
  if (process.env.WORLD_AUDIT_GRAPHICS === 'gfxv2') {
    for (const row of Object.values(report.textureContracts)) assert.equal(row.density, report.pack.scale);
    assert.equal(report.textureContracts.body.width, 260);
    assert.equal(report.textureContracts.body.pixelWidth, 260 * report.textureContracts.body.density);
    assert.equal(report.textureContracts.chest.width, 50);
    assert.equal(report.textureContracts.chest.pixelWidth, 50 * report.textureContracts.chest.density);
    assert.equal(report.textureContracts.mobile.cx, 13);
    assert.equal(report.textureContracts.mobile.cy, -4);
    assert.equal(report.textureContracts.mobile.width, report.textureContracts.mobile.w);
    assert.equal(report.textureContracts.mobile.pixelWidth,
      report.textureContracts.mobile.w * report.textureContracts.mobile.density);
  }
  report.targetPreview = await page.evaluate(async () => {
    const { targetCursor } = await globalThis.__auditImport('/src/managers/target-cursor.js');
    let reference;
    try {
      await targetCursor._setPreview(0x0e42, 0);
      const canvas = document.querySelector('#uo-build-preview canvas');
      if (!canvas) throw new Error('Missing item target preview');
      reference = await globalThis.createImageBitmap(await (await fetch('/assets/gfxv2/original/static/4e42.png')).blob());
      const original = document.createElement('canvas');
      original.width = reference.width; original.height = reference.height;
      original.getContext('2d').drawImage(reference, 0, 0);
      if (canvas.width !== original.width || canvas.height !== original.height) throw new Error('Target preview has changed logical dimensions');
      const actual = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const expected = original.getContext('2d').getImageData(0, 0, original.width, original.height).data;
      let intersection = 0, union = 0;
      for (let p = 3; p < actual.length; p += 4) {
        const a = actual[p] > 127, b = expected[p] > 127;
        if (a && b) intersection++; if (a || b) union++;
      }
      globalThis.__auditTargetPreviewPng = canvas.toDataURL();
      return { width: canvas.width, height: canvas.height, originalMaskOverlap: intersection / Math.max(1, union) };
    } finally { reference?.close(); targetCursor._clearPreview(); }
  });
  console.log('target preview', JSON.stringify(report.targetPreview));
  await writeFile(resolve(output, 'target-preview.png'), Buffer.from(await page.evaluate(() => {
    const png = globalThis.__auditTargetPreviewPng.split(',')[1];
    delete globalThis.__auditTargetPreviewPng;
    return png;
  }), 'base64'));
  assert.ok(report.targetPreview.originalMaskOverlap > .85, 'target preview must show the full sprite, matching its original silhouette');
  for (const name of cases) {
    await page.evaluate(async (name) => {
      const { profile } = await globalThis.__auditImport('/src/managers/profile-manager.js');
      profile.set('debug.skipLighting', name === 'without-lighting');
      if (name === 'dense-lights') {
        const { lightPoints } = await globalThis.__auditImport('/src/renderer/light-points.js');
        const p = globalThis.__uo.world.player;
        globalThis.__auditLightIds = [];
        for (let i = 0; i < 64; i++) globalThis.__auditLightIds.push(lightPoints.add({
          x: p.x + (i % 8) - 4, y: p.y + Math.floor(i / 8) - 4, z: 0,
          radius: 3, flicker: 0.08, color: 0xffc070,
        }));
      }
      if (name === 'crowd-walk') {
        const { world, gc } = globalThis.__uo;
        globalThis.__auditCrowdIds = [];
        for (let i = 0; i < 32; i++) {
          const mobile = world.ensureMobile(0xDD0000 + i);
          Object.assign(mobile, { name: `Motion audit ${i}`, body: i % 2 ? 0x191 : 0x190,
            hue: 0x83EA, direction: i % 8, x: world.player.x + (i % 8) - 4,
            y: world.player.y + Math.floor(i / 8) - 2, z: 0 });
          mobile.equipment = new Map([[22, { itemId: 0x1F03, hue: 0x35 + i }],
            [11, { itemId: i % 2 ? 0x203C : 0x203B, hue: 0x455 }], [3, { itemId: 0x170F, hue: 0 }]]);
          globalThis.__auditCrowdIds.push(mobile.serial);
        }
        globalThis.__auditWalkTicker = () => {
          const now = performance.now();
          for (const id of globalThis.__auditCrowdIds) gc.scene._mobiles.sprites.get(id)?.markMoving(now, false, 400);
        };
        gc.app.ticker.add(globalThis.__auditWalkTicker);
      }
    }, name);
    await page.waitForTimeout(800);
    await cdp.send('Profiler.start');
    report.cases[name] = await page.evaluate(async () => {
      const { clientPerfStats } = await globalThis.__auditImport('/src/core/game-controller.js');
      const { lightPoints } = await globalThis.__auditImport('/src/renderer/light-points.js');
      const samples = [];
      const observedTextures = new Map((globalThis.__auditCrowdIds ?? []).map(id => [id, new Set()]));
      globalThis.__auditRenderMs.length = 0;
      await new Promise((done) => {
        const start = performance.now();
        let previous = start;
        const frame = (now) => {
          samples.push(now - previous); previous = now;
          for (const [id, textures] of observedTextures) {
            const texture = globalThis.__uo.gc.scene._mobiles.sprites.get(id)?._sprite?.texture;
            if (texture?.width > 0) textures.add(texture._uoGfxV2File
              ?? `${texture.source.uid}:${texture.frame.x}:${texture.frame.y}:${texture.frame.width}:${texture.frame.height}`);
          }
          if (now - start < 4000) requestAnimationFrame(frame); else done();
        };
        requestAnimationFrame(frame);
      });
      const summary = (values) => {
        values.sort((a, b) => a - b);
        return { count: values.length, p50: values[Math.floor(values.length * .5)] || 0,
          p95: values[Math.floor(values.length * .95)] || 0, max: values.at(-1) || 0,
          mean: values.reduce((a, b) => a + b, 0) / Math.max(1, values.length) };
      };
      const scene = globalThis.__uo.gc.scene;
      const { assets } = await globalThis.__auditImport('/src/assets/asset-manager.js');
      return { frames: summary(samples), renderCpuMs: summary(globalThis.__auditRenderMs),
        graphics: { version: assets.graphicsVersion, ...assets.gfxV2Stats, atlasPages: assets._atlasPages.size,
          atlasEstimatedBytes: assets.atlasPageStats.estimatedBytes,
          estimatedTextureBytes: assets.atlasPageStats.estimatedBytes + assets.gfxV2Stats.liveBytes },
        performance: { ...clientPerfStats }, lighting: { ...lightPoints.lightFrameStats },
        streaming: scene._tiles.diagnosticsSnapshot(),
        filters: scene._worldLayer.children.filter((child) => child.filters?.length).length,
        drawObjects: scene._worldLayer.children.length,
        animationFramesObserved: Object.fromEntries([...observedTextures].map(([id, textures]) => [id, textures.size])),
        movingMobiles: (globalThis.__auditCrowdIds ?? []).filter((id) => {
          const sprite = scene._mobiles.sprites.get(id);
          return sprite?._anim.action === 'walk' && sprite?._sprite?.texture?.width > 0;
        }).length,
        overlay: { ...scene._light?.frameStats },
      };
    });
    const { profile: cpu } = await cdp.send('Profiler.stop');
    report.cases[name].cpuTop = cpu.nodes.filter((node) => node.hitCount)
      .sort((a, b) => b.hitCount - a.hitCount).slice(0, 18)
      .map(({ callFrame, hitCount }) => ({ function: callFrame.functionName, url: callFrame.url, line: callFrame.lineNumber, hits: hitCount }));
    if (name === 'dense-lights') assert.equal(report.cases[name].lighting.visible, 64, 'audit must measure the actual scene light registry');
    if (name === 'crowd-walk') assert.equal(report.cases[name].movingMobiles, 32, 'all stress-test mobiles must animate');
    if (name === 'crowd-walk') assert.equal(Object.values(report.cases[name].animationFramesObserved).filter(count => count > 1).length,
      32, 'all 32 mobiles must display changing textures during the measurement');
    await writeFile(resolve(output, `${name}.cpuprofile`), JSON.stringify(cpu));
    await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
    if (!['1', 'ai4x'].includes(process.env.WORLD_AUDIT_GFX_PREVIEW))
      assert.equal(report.cases[name].graphics.failures, 0, 'complete pack must load every requested sprite');
    console.log(name, JSON.stringify({ frames: report.cases[name].frames, render: report.cases[name].renderCpuMs,
      objects: report.cases[name].drawObjects, lights: report.cases[name].lighting.visible,
      cpuTop: report.cases[name].cpuTop.slice(0, 5) }));
    await page.screenshot({ path: resolve(output, `${name}.png`), timeout: 15_000 });
  }
  await page.evaluate(() => {
    const { gc, world } = globalThis.__uo;
    if (globalThis.__auditWalkTicker) gc.app.ticker.remove(globalThis.__auditWalkTicker);
    for (const id of globalThis.__auditCrowdIds ?? []) world.mobiles.delete(id);
    globalThis.__auditCrowdIds = [];
  });
  if (process.env.WORLD_AUDIT_DIALOGUE === '1') {
    await page.evaluate(async () => {
      const { world, gc } = globalThis.__uo;
      const { lightPoints } = await globalThis.__auditImport('/src/renderer/light-points.js');
      for (const id of globalThis.__auditLightIds ?? []) lightPoints.remove(id);
      world.player.hue = 0x83EA;
      world.player.equipment = new Map([
        [22, { itemId: 0x1F03, hue: 0x35 }], [11, { itemId: 0x203C, hue: 0x455 }],
        [3, { itemId: 0x170F, hue: 0 }],
      ]);
      const { NpcDialogGump } = await globalThis.__auditImport('/src/ui/gumps/npc-dialog-gump.js');
      const message = { requestId: 17, payload: { npcSerial: 0xB001, name: 'Isaac', title: 'The banker of Trinsic',
        portrait: { body: 0x190, hue: 0x83EA, equipment: [
          { layer: 22, itemId: 0x1F03, hue: 0x59 }, { layer: 11, itemId: 0x203B, hue: 0x455 },
          { layer: 3, itemId: 0x170F, hue: 0 },
        ] }, dialogue: { text: 'Welcome, traveler. These walls have guarded the fortunes of Trinsic for generations.\nWhat brings you to our city?' },
        actions: [{ id: 'town', label: 'Tell me about Trinsic.' }, { id: 'bank', label: 'I would like to open my bank.' },
          { id: 'leave', label: 'I am just passing through.' }], history: [{ speaker: 'Isaac', text: 'Welcome, traveler.' }] } };
      globalThis.__auditDialogMessage = message;
      const extract = gc.app.renderer.extract;
      const canvas = extract.canvas.bind(extract);
      globalThis.__auditPortraitFilters = [];
      globalThis.__auditRestoreExtract = () => { extract.canvas = canvas; };
      extract.canvas = (options) => {
        for (const child of options.target?.children ?? []) if (child.texture?._uoGfxV2) {
          for (const filter of child.filters ?? []) globalThis.__auditPortraitFilters.push({
            textureDensity: child.texture.source.resolution, filterDensity: filter.resolution,
          });
        }
        return canvas(options);
      };
      const dialog = new NpcDialogGump(message, { renderer: gc.app.renderer, stage: gc.app.stage });
      gc.scene._ui.addGump(dialog);
      globalThis.__auditDialog = dialog;
      globalThis.__auditChoices = [];
      globalThis.__uo.net.sendNodeUOMessage = (message) => globalThis.__auditChoices.push(message);
    });
    await page.waitForFunction(() => document.querySelectorAll('.uo-vn-actors canvas').length === 2
      && document.querySelector('.uo-vn[data-artwork="bank"]'), null, { timeout: 30_000 });
    report.portraitFilters = await page.evaluate(() => {
      globalThis.__auditRestoreExtract();
      return globalThis.__auditPortraitFilters;
    });
    if (process.env.WORLD_AUDIT_GRAPHICS === 'gfxv2') {
      assert.ok(report.portraitFilters.length >= 2, 'audit must inspect both hued portraits');
      for (const row of report.portraitFilters) assert.equal(row.filterDensity, row.textureDensity,
        'portrait hue must preserve the original texture density');
    }
    report.bodyHue = await page.evaluate(async () => {
      const { renderPaperdollPortrait } = await globalThis.__auditImport('/src/ui/npc-paperdoll-portrait.js');
      const rows = [];
      for (const body of [0x190, 0x191]) {
        const raw = await renderPaperdollPortrait(globalThis.__uo.gc.app.renderer, { body, hue: 0 });
        const hued = await renderPaperdollPortrait(globalThis.__uo.gc.app.renderer, { body, hue: 0x83EA });
        const before = raw.getContext('2d').getImageData(0, 0, raw.width, raw.height).data;
        const after = hued.getContext('2d').getImageData(0, 0, hued.width, hued.height).data;
        let headPixels = 0, coloredHeadPixels = 0, changedHeadPixels = 0;
        const count = Math.min(before.length, after.length, Math.floor(raw.height * .17) * raw.width * 4);
        for (let i = 0; i < count; i += 4) {
          if (before[i + 3] < 200 || after[i + 3] < 200 || before[i] < 24
            || Math.max(before[i], before[i + 1], before[i + 2])
              - Math.min(before[i], before[i + 1], before[i + 2]) > 10) continue;
          headPixels++;
          if (after[i] - after[i + 2] > 10) coloredHeadPixels++;
          if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1])
            + Math.abs(before[i + 2] - after[i + 2]) > 15) changedHeadPixels++;
        }
        rows.push({ body, width: raw.width, height: raw.height, headPixels, coloredHeadPixels,
          changedHeadPixels, coloredHeadRatio: coloredHeadPixels / Math.max(1, headPixels) });
      }
      return rows;
    });
    console.log('body hue', JSON.stringify(report.bodyHue));
    for (const row of report.bodyHue) {
      assert.ok(row.headPixels > 20, 'skin hue audit must inspect opaque head pixels');
      assert.ok(row.coloredHeadRatio > .7, 'skin hue must color the neutral pixels of both faces');
    }
    report.dialogueFrames = await page.evaluate(async () => {
      const intervals = [];
      let previous = performance.now();
      const end = previous + 4000;
      await new Promise((resolve) => requestAnimationFrame(function frame(now) {
        intervals.push(now - previous); previous = now;
        if (now < end) requestAnimationFrame(frame); else resolve();
      }));
      intervals.sort((a, b) => a - b);
      const image = document.querySelector('.uo-vn-artwork');
      return { count: intervals.length, p50: intervals[Math.floor(intervals.length * .5)],
        p95: intervals[Math.floor(intervals.length * .95)],
        artwork: { width: image.naturalWidth, height: image.naturalHeight, url: image.getAttribute('src') },
        worldCapture: !!document.querySelector('.uo-vn canvas.uo-vn-backdrop') };
    });
    assert.equal(await page.evaluate(() => {
      const close = document.querySelector('[data-vn-close]');
      const r = close.getBoundingClientRect();
      return close.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), true, 'conversation must cover the command/debug panels');
    await page.screenshot({ path: resolve(output, 'dialogue-desktop.png') });
    await page.getByRole('button', { name: 'History', exact: true }).click();
    assert.match(await page.locator('[data-vn-text]').innerText(), /Isaac: Welcome/);
    await page.getByRole('button', { name: 'Back to dialogue' }).click();
    await page.getByRole('button', { name: 'Hide UI' }).click();
    assert.equal(await page.locator('[data-vn-text]').isVisible(), false);
    await page.getByRole('button', { name: 'Show dialogue' }).click();
    await page.keyboard.press('1');
    assert.equal(await page.evaluate(() => globalThis.__auditChoices.filter((row) => row.payload.operation === 'select').length), 1);
    await page.evaluate(() => globalThis.__auditDialog.applyMessage(globalThis.__auditDialogMessage));
    await page.evaluate(() => {
      globalThis.__auditMaleCanvas = document.querySelector('[data-vn-player] canvas');
      globalThis.__uo.world.player.body = 0x191;
      globalThis.__auditDialog.applyMessage(globalThis.__auditDialogMessage);
    });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-vn-player] canvas');
      return canvas && canvas !== globalThis.__auditMaleCanvas;
    });
    await page.screenshot({ path: resolve(output, 'dialogue-female-desktop.png') });
    await page.setViewportSize({ width: 768, height: 700 });
    await page.screenshot({ path: resolve(output, 'dialogue-small.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => globalThis.__auditDialog.applyMessage({ ...globalThis.__auditDialogMessage,
      payload: { ...globalThis.__auditDialogMessage.payload, title: 'The guard', dialogue: { text: 'The gates of Trinsic are safe tonight.' } } }));
    await page.waitForSelector('.uo-vn[data-artwork="town"]');
    report.townArtwork = await page.evaluate(async () => {
      const image = document.querySelector('.uo-vn-artwork');
      await image.decode();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { width: image.naturalWidth, height: image.naturalHeight, url: image.getAttribute('src'),
        opacity: window.getComputedStyle(image).opacity, worldCapture: !!document.querySelector('canvas.uo-vn-backdrop') };
    });
    await page.screenshot({ path: resolve(output, 'dialogue-town-small.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-npc-dialog]').count(), 0);
    await page.route('**/custom/npc-dialog/bank-candlelight-v1.webp*', (route) => route.abort());
    await page.evaluate(async () => {
      const { NpcDialogGump } = await globalThis.__auditImport('/src/ui/gumps/npc-dialog-gump.js');
      const { gc } = globalThis.__uo;
      const dialog = new NpcDialogGump(globalThis.__auditDialogMessage, { renderer: gc.app.renderer, stage: gc.app.stage });
      gc.scene._ui.addGump(dialog); globalThis.__auditDialog = dialog;
      // A unique request also bypasses Chromium's decoded image cache.
      dialog._artwork.src += '?audit-failure=1';
    });
    await page.waitForSelector('canvas.uo-vn-backdrop');
    assert.equal(await page.locator('.uo-vn-artwork--ready').count(), 0);
    await page.keyboard.press('Escape');
    report.dialogue = { portraits: 2, femaleEquipment: true, selectionSentOnce: true, history: true, hide: true,
      responsive: true, bankArtwork: true, townArtwork: true, missingArtworkFallback: true, cleanup: true };
  }
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  if (errors.length) throw new Error(errors.join('\n'));
} finally { await browser.close(); }
