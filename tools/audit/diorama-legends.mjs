import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

// A private shard, normal Trammel blocks, real NPC spawns and camera input.
export async function legends({ page, visit, face, originals, setClimate, out, openCamera, close }) {
  const pack = originals ? 'originals' : 'classic';
  const dir = path.join(out, 'legends', pack);
  await mkdir(dir, { recursive: true });
  const report = [];
  const rigs = [];
  page.on('response', (r) => {
    if (r.url().includes('/client-rigs/')) rigs.push([r.status(), new URL(r.url()).pathname]);
  });
  const command = async (line) => {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(line);
    await chat.press('Enter');
  };
  const go = async (x, y, z) => {
    await command(`[go ${x} ${y} ${z}`);
    await page.waitForFunction(
      ([x, y]) => {
        const { world } = window.__uo;
        return world.mapId === 1 && world.player?.x === x && world.player?.y === y;
      },
      [x, y],
      { timeout: 10000 },
    );
    await page.waitForTimeout(600);
  };
  async function spawn(name, body) {
    const count = () =>
      page.evaluate(
        (body) => [...window.__uo.world.mobiles.values()].filter((m) => m.body === body).length,
        body,
      );
    const old = await count();
    await command('[spawnmob ' + name);
    await page.waitForTimeout(300);
    console.log(
      'Spawn',
      name,
      await page.evaluate(() =>
        [...window.__uo.world.mobiles.values()].map((m) => [m.body, m.x, m.y, m.visualKey]).slice(-5),
      ),
    );
    await page.waitForFunction(
      ([body, old]) => [...window.__uo.world.mobiles.values()].filter((m) => m.body === body).length > old,
      [body, old],
      { timeout: 8500 },
    );
  }
  const view = page.locator('.uo-diorama');
  const leave = async () => {
    await page.keyboard.press('KeyH');
    await close();
  };
  const eyes = async (yaw, tilt, climate) => {
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    await face(yaw, tilt);
    await setClimate(climate);
    await page.keyboard.press('KeyH');
    await page.mouse.move(2, 2);
    await page.waitForTimeout(770);
  };
  const shot = async (name) => {
    const stats = await page.evaluate(async () => {
      const { gc, world } = window.__uo;
      const { assets } = await import('/src/assets/asset-manager.js');
      const gl = document.querySelector('.uo-diorama canvas').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return {
        gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        error: gl?.getError(),
        pack: assets.graphicsVersion,
        ...gc.scene.viewOverlay.diagnostics().graphics,
        pos: [world.player.x, world.player.y, world.player.z],
        heap: performance.memory?.usedJSHeapSize,
        observed: [...world.mobiles.values()].slice(0, 6).map((m) => [m.body, m.x, m.y, m.visualKey]),
      };
    });
    await page.screenshot({ path: path.join(dir, name + '.png') });
    console.log(name, JSON.stringify(stats));
    assert.equal(stats.pack, pack);
    assert.ok(!stats.error);
    assert.equal(await view.getAttribute('data-threaded'), 'true');
    report.push({ name, ...stats });
  };
  const sample = async () => {
    const result = await page.evaluate(async () => {
      const a = [],
        drawIntervals = [];
      let last, lastDraw;
      const start = performance.now();
      const first = window.__uo.gc.scene.viewOverlay.diagnostics().graphics;
      const seen = new Set();
      while (performance.now() - start < 1800) {
        const at = await new Promise((r) => requestAnimationFrame(r));
        const graphics = window.__uo.gc.scene.viewOverlay.diagnostics().graphics;
        if (!seen.has(graphics.frames)) {
          if (lastDraw) drawIntervals.push(at - lastDraw);
          lastDraw = at;
          seen.add(graphics.frames);
        }
        if (last) a.push(at - last);
        last = at;
      }
      a.sort((a, b) => a - b);
      drawIntervals.sort((a, b) => a - b);
      const final = window.__uo.gc.scene.viewOverlay.diagnostics().graphics;
      return {
        rafMedian: a[Math.floor(a.length * 0.5)],
        raf95: a[Math.floor(a.length * 0.95)],
        submitted: final.frames - first.frames,
        raf: a.length,
        drawMedian: drawIntervals[Math.floor(drawIntervals.length * 0.5)],
        draw95: drawIntervals[Math.floor(drawIntervals.length * 0.95)],
        seconds: (performance.now() - start) / 1000,
        bytes: final.uploadBytes - first.uploadBytes,
      };
    });
    Object.assign(report.at(-1), result);
    console.log(result);
  };
  await visit('gate', null);
  if (process.argv.includes('--show')) {
    // Let the first terrain build finish before the recording starts. Without
    // --film we also exercise the shortcut directly from the 2D map.
    const filming = process.argv.includes('--film');
    if (filming) await go(1388, 1626, 30);
    else await command('[gmland legends');
    await page.waitForFunction(() => window.__uo.world.player.x === 1388);
    await page.keyboard.press('F8');
    await page.locator('.uo-diorama[data-ready=true]').waitFor();
    console.log('Initial heading', await page.locator('.d-heading b').textContent());
    await setClimate('Sunset');
    if (filming) {
      await face(270);
      await page.keyboard.press('Enter');
      await command('[gmland legends');
    }
    await page.keyboard.press('KeyH');
    await page.mouse.move(2, 2);
    const film = filming
      ? await (await import('./diorama-stride.mjs')).recordCanvas(page, path.join(dir, 'rehearsal.webm'))
      : null;
    const body = async (id) =>
      page.waitForFunction(
        (body) => [...window.__uo.world.mobiles.values()].some((m) => m.body === body),
        id,
        { timeout: 10000 },
      );
    await body(50);
    await page.waitForFunction(
      () => window.__uo.gc.scene.viewOverlay.diagnostics().graphics.rigActors >= 2,
      null,
      { timeout: 4700 },
    );
    await shot('rehearsal');
    await body(1400);
    await page.waitForTimeout(720);
    await shot('rehearsal-rex');
    await body(197);
    await page.locator('.uo-diorama[data-fx=true]').waitFor({ timeout: 6000 });
    await page.waitForTimeout(265);
    await shot('rehearsal-fire');
    await page.waitForFunction(
      () => [...window.__uo.world.mobiles.values()].some((m) => m.body === 197 && m.hp === 48),
      null,
      { timeout: 5700 },
    );
    await page.waitForTimeout(323);
    await shot('rehearsal-ice');
    await page.waitForFunction(
      () => [...window.__uo.world.mobiles.values()].some((m) => m.body === 197 && m.hp === 19),
      null,
      { timeout: 5700 },
    );
    await page.waitForTimeout(286);
    await shot('rehearsal-finale');
    await page.waitForFunction(() => window.__uo.world.mobiles.size === 1, null, { timeout: 6500 });
    await film?.();
    await leave();
    return;
  }
  await go(1399, 1626, 28);
  await spawn('skeleton', 50);
  await go(1403, 1627, 28);
  await eyes(284, 38, 'Sunset');
  await page
    .waitForFunction(() => window.__uo.gc.scene.viewOverlay.diagnostics().graphics.rigActors > 0, null, {
      timeout: 6000,
    })
    .catch(() => {});
  console.log('Fetched', rigs);
  await shot('bones');
  assert.ok(report.at(-1).rigActors > 0, 'Missing animated rig');
  assert.ok(
    report.at(-1).observed.some((v) => v[3] === 'skeleton'),
    'Missing negotiated appearance',
  );
  await setClimate('Night');
  await page.waitForTimeout(330);
  await shot('night-watch');
  await sample();
  await leave();
  await go(1381, 1625, 30);
  await spawn('crimson-dragon', 197);
  await go(1388, 1627, 30);
  await eyes(286, -15, 'Rain');
  await shot('dragon');
  await sample();
  await setClimate('Sunset');
  await page.waitForTimeout(420);
  await shot('wings');
  // Controlled replay of an actual projectile payload, independent of AI
  // aggro against staff. Spawn, location and geometry remain shard-owned.
  await page.evaluate(async () => {
    const { bus } = await import('/src/core/event-bus.js');
    const { world } = window.__uo;
    const source = [...world.mobiles.values()].find((m) => m.body === 197 && !m.hidden);
    assertSource(source);
    function assertSource(m) {
      if (!m) throw Error('Missing dragon');
    }
    bus.emit('fx:graphic', {
      type: 0,
      sourceSerial: source.serial,
      targetSerial: world.player.serial,
      graphic: 0x36d4,
    });
  });
  await page.waitForTimeout(185);
  await shot('breath-replay');
  await leave();
  await go(1444, 1698, 0);
  await eyes(300, -22, 'Storm');
  await shot('market');
  await sample();
  await leave();
  await go(5521, 671, 22);
  await eyes(270, 8, 'Day');
  await shot('depths');
  await sample();
  await leave();
  await go(1380, 1619, 30);
  await spawn('blood-fox', 1423);
  await go(1382, 1620, 30);
  await eyes(296, 117, 'Day');
  await shot('fox');
  await leave();
  await go(1381, 1632, 30);
  await spawn('t-rex', 1400);
  await go(1387, 1634, 30);
  await eyes(288, 15, 'Day');
  await shot('rex');
  await leave();
  if (process.argv.includes('--crowd')) {
    const run = (line) =>
      page.evaluate(async (text) => {
        const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
        window.__uo.net.send(buildUnicodeSpeech(text));
      }, line);
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 8; i++) {
        const x = 1380 + i,
          y = 1621 + j * 2;
        await run(`[go ${x} ${y} 30`);
        await page.waitForFunction(
          ([x, y]) => window.__uo.world.player.x === x && window.__uo.world.player.y === y,
          [x, y],
          { timeout: 5000 },
        );
        await run('[spawnmob ' + ['skeleton', 'orc', 'blood-fox', 'ettin'][(i + j) % 4]);
        await page.waitForTimeout(140);
      }
    }
    await go(1384, 1632, 30);
    await eyes(0, 19, 'Rain');
    await page.waitForTimeout(440);
    await shot('crowd');
    await sample();
    console.log('Crowd:', await view.locator('output').textContent());
    assert.ok(report.at(-1).rigActors >= 1);
    await page.evaluate(() => {
      const el = document.querySelector('.d-kit select[name=quality]');
      el.value = 'low';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(880);
    await shot('crowd-low');
    await sample();
    assert.equal(report.at(-1).quality, 'low');
    await leave();
  }
  await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
