// Render live creation, dialogue and a returning 0xA9 character on an
// isolated rehearsal shard. No roster or dialogue data are injected.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { createServer } from '../../apps/client/node_modules/vite/dist/node/index.js';
import { LabSupervisor } from '../../apps/server/src/lab/supervisor.js';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.join(repo, 'apps/client');
const pack = process.argv.includes('--originals') ? 'originals' : 'classic';
const out = path.join(repo, 'artifacts/diorama/portraits', pack);
const lab = new LabSupervisor({
  scriptsDir: path.join(repo, 'apps/scripts/src'),
  saveDir: path.join(repo, 'artifacts', randomUUID()),
});
const errors = [];
const report = { pack, errors };
let browser, vite, page, url;
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') });
const click = (selector) => page.locator(selector).click();
const idle = () =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

async function setup() {
  lab.run('reset', { layout: 'town' });
  await lab.task;
  assert.equal(lab.error, '');
  vite = await createServer({ root, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
  await vite.listen();
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  page = await browser.newPage({ viewport: { width: 1344, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on('console', (e) => {
    if (/INVALID_OPERATION|WebGL.*warning|\[npc-dialog\]|shader.*failed|\[portrait/i.test(e.text()))
      console.log(e.text().slice(0, 200));
  });
  if (pack === 'classic')
    await page.route('**/custom/nodeuo-originals/**', (route) => route.fulfill({ status: 404 }));
  await page.addInitScript((choice) => localStorage.setItem('uo.graphicsVersion', choice), pack);
  await page.route('http://localhost:5173/**', (route) => {
    const target = new URL(route.request().url());
    target.host = '127.0.0.1:' + vite.httpServer.address().port;
    return route.continue({ url: target.href });
  });
  url = 'http://localhost:5173/?gmLand=' + lab.ports.ws;
}

async function signIn() {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.fill('#m-account', 'architect');
  await page.fill('#m-password', lab.pass);
  if (!(await page.isVisible('#m-port'))) await click('.uo-connection-settings summary');
  await page.fill('#m-host', '127.0.0.1');
  await page.fill('#m-port', String(lab.ports.ws));
  await click('#m-login');
  // The single-shard flow automatically leaves server selection after 30 ms.
  await page.waitForSelector('#cs-new');
}

const painted = async (container, three = true) => {
  const selector =
    container + (three ? ' canvas[data-model-portrait]' : ' canvas:not([data-model-portrait])');
  await page.waitForSelector(selector);
  await idle();
  const summary = await page
    .locator(selector)
    .first()
    .evaluate((canvas) => {
      const { width: w, height: h } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      let opaque = 0,
        hash = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] > 170) opaque++;
        hash = Math.imul(hash ^ pixels[i] ^ (pixels[i + 1] << 8) ^ (pixels[i + 2] << 16), 16777619) >>> 0;
      }
      return { opaque, hash };
    });
  assert(summary.opaque > 200);
  return summary;
};

async function creation() {
  await click('#cs-new');
  await page.fill('#cc-name', 'Seren');
  await painted('#cc-preview', false);
  await shot('creation-2d');
  await click('[data-portrait=model]');
  report.human = await painted('#cc-preview');
  await shot('creation-human');
  await click('[data-portrait=right]');
  assert.notEqual((await painted('#cc-preview')).hash, report.human.hash);
  await click('[data-portrait=left]');
  await click('[data-portrait=zoom]');
  report.face = await painted('#cc-preview');
  await shot('creation-face');
  await page.selectOption('#cc-race', '2');
  report.gargoyle = await painted('#cc-preview');
  await shot('creation-gargoyle');
  await page.selectOption('#cc-race', '1');
  await page.locator('input[name=cc-sex][value="1"]').evaluate((e) => e.click());
  report.elf = await painted('#cc-preview');
  assert.equal(
    new Set([report.human.hash, report.face.hash, report.elf.hash, report.gargoyle.hash]).size,
    4,
  );
  await page.selectOption('#cc-shirt-hue', { index: 3 });
  await page.waitForSelector('#cc-preview .uo-preview-frame[aria-busy=false]');
  report.dye = await painted('#cc-preview');
  assert.notEqual(report.dye.hash, report.elf.hash);
  await shot('creation-elf');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#cc-preview').scrollIntoViewIfNeeded();
  await shot('creation-mobile');
  await page.setViewportSize({ width: 1344, height: 900 });
  for (const id of ['cc-next', 'cc-next', 'cc-finish']) await click('#' + id);
  await page.waitForFunction(
    () => window.__uo?.world?.player?.serial && window.__uo.gc.scene?._field,
    null,
    { timeout: 85000 },
  );
  await page.waitForFunction(() =>
    Object.keys(localStorage).some((key) => key.startsWith('uo.roster.v1:')),
  );
  console.log('Creation verified', report);
}

async function dialogue() {
  // The Moonwell guide opens the GM workbench. Use the actual innkeeper
  // standing on the east edge of the plaza, including before names arrive.
  await page.waitForFunction(() => {
    const { mobiles, player: p } = window.__uo.world;
    return [...mobiles.values()].some((m) => m.x === p.x + 3 && m.y === p.y + 2);
  });
  const opened = await page.evaluate(async () => {
    const { world } = globalThis.__uo;
    const { net } = await import('/src/net/net-client.js');
    const { buildUseReq } = await import('/src/net/outgoing.js');
    const p = world.player;
    const nearby = [...world.mobiles.values()].filter(
      (m) =>
        m !== p && [400, 401].includes(m.body) && Math.max(Math.abs(m.x - p.x), Math.abs(m.y - p.y)) <= 7,
    );
    const npc = nearby.find((m) => m.x === p.x + 3 && m.y === p.y + 2);
    if (!npc) return false;
    net.send(buildUseReq(npc.serial));
    return true;
  });
  assert(opened, 'No humanoid speaker in range');
  await painted('[data-vn-npc]', false);
  await painted('[data-vn-player]', false);
  await shot('dialogue-2d');
  await click('[data-vn-models]');
  report.npc = await painted('[data-vn-npc]');
  report.player = await painted('[data-vn-player]');
  const clipped = await page.locator('.uo-vn-actor canvas').evaluateAll((nodes) =>
    nodes.some((canvas) => {
      for (const x of [0, canvas.width - 1]) {
        const { data } = canvas.getContext('2d').getImageData(x, 0, 1, canvas.height);
        for (let i = 3; i < data.length; i += 4) if (data[i] > 170) return true;
      }
      return false;
    }),
  );
  assert.equal(clipped, false, 'The model extends beyond the dialogue canvas');
  await shot('dialogue-3d');
  await page.setViewportSize({ width: 390, height: 844 });
  await idle();
  await shot('dialogue-mobile');
  await page.setViewportSize({ width: 1344, height: 900 });
  await click('[data-vn-models]');
  await painted('[data-vn-npc]', false);
  await click('[data-vn-close]');
  await page.waitForSelector('[data-npc-dialog]', { state: 'detached' });
  console.log('Dialogue verified', report.npc, report.player);
}

async function roster() {
  await signIn();
  await click('.uo-char-slot:not(.empty)');
  await click('#cs-portrait');
  await painted('#cs-inspect', false);
  assert.equal(await page.textContent('#cs-inspect small'), 'Last seen here');
  await click('#cs-inspect [data-portrait=model]');
  report.returning = await painted('#cs-inspect');
  await shot('roster-3d');
  await click('#cs-inspect [data-portrait=zoom]');
  await page.setViewportSize({ width: 390, height: 844 });
  await idle();
  await shot('roster-face-mobile');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#cs-inspect'), false);
  assert.equal(await page.isEnabled('#cs-play'), true);
  console.log('Roster verified', report.returning);
}

try {
  await mkdir(out, { recursive: true });
  await setup();
  await signIn();
  await creation();
  await dialogue();
  await roster();
  assert.deepEqual(errors, []);
  await rm(path.join(out, 'failure.png'), { force: true });
  console.log('Portrait screens passed', out);
} catch (error) {
  if (page) await shot('failure').catch(() => {});
  throw error;
} finally {
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser?.close();
  await vite?.close();
  await lab.dispose();
  if (
    path.dirname(lab.root) === path.join(repo, 'apps/scripts/.gm-land') &&
    /^[a-f0-9]{16}$/.test(path.basename(lab.root))
  ) {
    await rm(lab.root, { recursive: true, force: true, maxRetries: 3 });
  }
}
