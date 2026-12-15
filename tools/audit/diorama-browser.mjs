// Exercise the live scene through an isolated town and a one-time GM ticket.
// Run with node tools/audit/diorama-browser.mjs from the repository root.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { createServer } from '../../apps/client/node_modules/vite/dist/node/index.js';
import { LabSupervisor } from '../../apps/server/src/lab/supervisor.js';
import { center, zoneFor } from '../../apps/server/src/lab/green-acres.js';
import { climates } from '../../apps/server/src/lab/climates.js';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.join(repo, 'apps/client');
const out = path.join(repo, 'artifacts/diorama');
const lab = new LabSupervisor({
  scriptsDir: path.join(repo, 'apps/scripts/src'),
  saveDir: path.join(repo, 'artifacts', randomUUID()),
});
let browser, vite, page;

async function join() {
  // Keep the sign-in origin expected by lab-join.js while serving every
  // request from this private Vite instance, even when port 5173 is busy.
  await page.route('http://localhost:5173/**', (route) => {
    const url = new URL(route.request().url());
    url.host = '127.0.0.1:' + vite.httpServer.address().port;
    return route.continue({ url: url.href });
  });
  await page.addInitScript(() => {
    if (location.origin === 'http://localhost:5173') {
      localStorage.setItem('uo.viewport.v2', JSON.stringify({ w: 1380, h: 720 }));
    }
  });
  const session = {
    token: randomUUID(),
    account: 'diorama',
    source: 'account',
    created: Date.now(),
    freshUntil: Date.now() + 300_000,
  };
  const { adminPort, ticket } = await lab.launch(session, () => 'GM', 'game');
  await page
    .goto(`http://127.0.0.1:${adminPort}/login#gmLaunch=${ticket}`, { waitUntil: 'commit' })
    .catch(() => {
      throw Error('Temporary GM Land sign-in failed.');
    });
  await page.waitForFunction(() => location.origin === 'http://localhost:5173' && !location.hash);
  assert.equal(new URL(page.url()).searchParams.get('gmLand'), String(lab.ports.ws));
  await page.click('#cs-new');
  await page.fill('#cc-name', 'Alwen');
  await page.click('#cc-next');
  await page.click('#cc-next');
  await page.click('#cc-finish');
  await page.waitForFunction(() => window.__uo?.world?.player?.serial && window.__uo.gc.scene?._ui);
  const serial = await page.evaluate(() => window.__uo.world.player.serial);
  await lab.request('poll');
  assert.equal(lab.info.players.find((p) => p.serial === serial)?.role, 'GM');
}
async function visit(zone) {
  const climate = climates.find((c) => c.id === zone);
  const { x, y } = climate ? { x: center.x + climate.x, y: center.y + climate.y } : zoneFor(zone);
  await page.evaluate(async (id) => {
    const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
    window.__uo.net.send(buildUnicodeSpeech('[gmland ' + id));
  }, zone);
  // A teleport acknowledgement alone can precede both the world objects
  // and the static block workers. Wait for objects belonging to this zone.
  await page.waitForFunction(
    ({ x, y }) => {
      const { world, gc } = window.__uo;
      const tiles = gc.scene?._tiles;
      if (world.player?.x !== x || world.player?.y !== y || !tiles?.visuals?.has(((y >> 3) << 16) | (x >> 3)))
        return false;
      let near = 0;
      for (const item of world.items.values()) {
        if (
          Math.abs(item.x - x) <= 8 &&
          Math.abs(item.y - y) <= 8 &&
          tiles.items.has(item.serial) &&
          ++near >= 12
        )
          return true;
      }
      return false;
    },
    { x, y },
  );
  await page.waitForTimeout(1250);
  const chat = page.locator('.uo-chat-input');
  await chat.fill('[3d');
  await chat.press('Enter');
  await page.locator('.uo-diorama canvas').first().waitFor();
  await page.waitForFunction(() => document.querySelector('.uo-diorama')?.dataset.ready === 'true');
  assert.equal(await page.locator('.uo-diorama').count(), 1, 'One diorama per open');
}
async function frame(name) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(550);
  const status = await page.locator('.uo-diorama output').innerText();
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log(name + '.png', status);
  assert(status.trim(), 'Missing scene statistics for ' + name);
}
async function close() {
  await page.locator('.uo-diorama [data-close]').click();
  await page.locator('.uo-diorama').waitFor({ state: 'detached', timeout: 5000 });
  assert.equal(await page.locator('.uo-diorama canvas').count(), 0);
}
try {
  await mkdir(out, { recursive: true });
  lab.run('reset', { layout: 'town' });
  await lab.task;
  assert.equal(lab.error, '');
  assert.equal(lab.info.failed, 0, JSON.stringify(lab.info.scriptErrors));
  vite = await createServer({ root, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
  await vite.listen();
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  page = await browser.newPage({ viewport: { width: 1440, height: 940 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(45_000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await join();
  // The GM field is mostly empty. Exercise a dense block with a signed
  // elevation too, so a failed module worker cannot hide behind fallback.
  const decoded = await page.evaluate(async () => {
    const { decodeStaticBatch } = await import('/src/assets/static-block-pool.js');
    const data = new Uint8Array(2 * 7 * 320);
    data.set([32, 11, 2, 3, 253, 14, 0]);
    const batch = await decodeStaticBatch(
      new DataView(data.buffer),
      [
        { offset: 10, size: 2240 },
        { offset: 2250, size: 2240 },
      ],
      10,
    );
    return batch && [batch[0][0], batch[1].length];
  });
  assert.deepEqual(decoded, [{ id: 0xb20, x: 2, y: 3, z: -3, hue: 14 }, 320]);
  await visit('gate');
  await frame('moonwell');
  const origin = await page.evaluate(() => [window.__uo.world.player.x, window.__uo.world.player.y]);
  const canvas = page.locator('.uo-diorama canvas').first();
  const b = await canvas.boundingBox();
  assert(b?.width > 100 && b.height > 100, 'Diorama canvas is too small');
  const before = await canvas.screenshot();
  await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.53);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.62, b.y + b.height * 0.47, { steps: 18 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const rotated = await canvas.screenshot();
  assert(!before.equals(rotated), 'Drag did not change the view.');
  await page.locator('.uo-diorama [data-night]').click();
  await frame('midnight');
  assert(!rotated.equals(await canvas.screenshot()), 'Night mode did not change the view.');
  await close();
  assert.deepEqual(
    await page.evaluate(() => [window.__uo.world.player.x, window.__uo.world.player.y]),
    origin,
  );
  const chat = page.locator('.uo-chat-input');
  await chat.fill('[inspectworld');
  await chat.press('Enter');
  await page.waitForSelector('.nodeuo-inspector output');
  const trace = await page.evaluate(() => ({
    serial: Number(document.querySelector('.nodeuo-inspector input').value),
    player: window.__uo.world.player.serial,
  }));
  page.once('dialog', (dialog) => dialog.accept());
  await page.click('[data-share]');
  await page.waitForFunction(
    () => !document.querySelector('.nodeuo-inspector footer')?.textContent.startsWith('Local only'),
    null,
    { timeout: 10000 },
  );
  console.log('Render probe', await page.locator('.nodeuo-inspector footer').innerText());
  const report = await lab.request('atelier', { op: 'inspect', ...trace });
  assert(report.present && report.sent && report.samples.length === 1, 'Missing visibility sample');
  await page.click('[data-pick]');
  const point = await page.evaluate(() => {
    const { world, gc } = window.__uo;
    return gc.scene._worldPicker.worldScreenPoint(world.player.x, world.player.y, world.player.z);
  });
  await page.mouse.click(point.x, point.y - 12);
  await page.waitForFunction(() =>
    document.querySelector('.nodeuo-inspector footer')?.textContent.includes('Live entity'),
  );
  await page.click('.nodeuo-inspector [data-close]');
  for (const zone of ['lamps', 'frost']) {
    await visit(zone);
    await frame(zone);
    await close();
  }
  assert.deepEqual(errors, []);
  console.log('Diorama OK. Rotation, night, three districts and repeated open and close.');
} catch (error) {
  if (page) {
    console.error(
      await page
        .locator('.uo-diorama output')
        .textContent({ timeout: 500 })
        .catch(() => 'No diorama status.'),
    );
    await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  await vite?.close();
  await lab.dispose();
  if (
    path.dirname(lab.root) === path.join(repo, 'apps/scripts/.gm-land') &&
    /^[a-f0-9]{16}$/.test(path.basename(lab.root))
  )
    await rm(lab.root, { recursive: true, force: true, maxRetries: 3 });
}
