import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { build } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../.screenshots/menus/character-roster/', import.meta.url));
const fixture = `
import { LoginScene, LoginSteps } from '/src/scenes/login-scene.js';
import { net } from '/src/net/net-client.js';
const scene = new LoginScene({domMount: element => document.body.append(element), setStatus() {}});
scene._mountBg();
scene._slotCount = 7;
scene._characters = Array.from({length: 7}, (_, slot) => ({slot, name: ''}));
scene._characters[0].name = 'Elena'; scene._characters[6].name = 'Morgan';
scene._step = LoginSteps.CharacterSelection;
net.nodeUOJsonTransport = true; net.nodeUONegotiated = true; net.nodeUOCharacterSlots = 7;
scene._prepareWorld = async () => {};
const sends = []; net.send = packet => { sends.push([...packet]); return true; };
scene._renderCharacterSelection();
globalThis.__rosterAudit = {scene, net, sends, LoginSteps};
`;
const html = '<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="/roster-fixture.js"></script></body></html>';
// Build the production modules into an in-memory fixture. A cold dev-server
// optimizer can stall a large, concurrent ESM request graph; testing that
// optimizer is unrelated to the production roster behavior exercised here.
const compiled = await build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, minify: false, target: 'es2022',
    rolldownOptions: { input: 'virtual:roster-fixture', output: { entryFileNames: 'roster-fixture.js' } } },
  plugins: [{ name: 'character-roster-fixture',
    resolveId(id) { if (id === 'virtual:roster-fixture') return '\0nodeuo-roster-fixture'; },
    load(id) { if (id === '\0nodeuo-roster-fixture') return fixture; },
  }],
});
const files = new Map((Array.isArray(compiled) ? compiled : [compiled])
  .flatMap((bundle) => bundle.output).map((entry) => [`/${entry.fileName}`, entry.type === 'chunk' ? entry.code : entry.source]));
assert.ok(files.has('/roster-fixture.js'), 'production roster fixture bundle is missing');
const server = createServer((request, response) => {
  const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
  const body = pathname === '/__roster-audit' ? html : files.get(pathname);
  if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
  if (body == null) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': pathname === '/__roster-audit' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
    'cache-control': 'no-store' });
  response.end(body);
});
let browser;
let page;
const pending = new Map();
const failed = [];
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => pending.set(request, { url: request.url(), type: request.resourceType(), startedAt: Date.now() }));
  page.on('requestfinished', (request) => pending.delete(request));
  page.on('requestfailed', (request) => {
    pending.delete(request);
    failed.push({ url: request.url(), error: request.failure()?.errorText });
  });
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 900 });
    // The local UI is the contract. A browser load event also waits for
    // incidental resources and is unrelated to whether the roster is usable.
    await page.goto(`http://127.0.0.1:${server.address().port}/__roster-audit`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!globalThis.__rosterAudit
      && document.querySelectorAll('.uo-char-slot').length === 7, null, { timeout: 15_000 });
    assert.equal(await page.locator('.uo-char-slot').count(), 7);
    await page.locator('[data-slot="6"]').click();
    await page.locator('#cs-play').click();
    await page.evaluate(()=>{globalThis.__rosterAudit.scene._loadingStartedAt-=16000;});
    await page.waitForSelector('#uo-entry-cancel',{state:'visible',timeout:3000});
    assert.equal(await page.evaluate(()=>globalThis.__rosterAudit.sends.length),1,'a delayed shard must not trigger resubmission');
    const selected = await page.evaluate(() => {
      const packet = globalThis.__rosterAudit.sends.at(-1);
      return (packet[65] * 0x1000000) + (packet[66] << 16) + (packet[67] << 8) + packet[68];
    });
    assert.equal(selected, 6, 'play must keep the original high slot ID');
    await page.evaluate(() => {
      const { scene, net, LoginSteps } = globalThis.__rosterAudit;
      scene._setStep(LoginSteps.CharacterSelection);
      net.nodeUOCharacterSlots = 2;
      scene._renderCharacterSelection();
    });
    assert.deepEqual(await page.locator('.uo-char-slot').evaluateAll((rows) => rows.map((row) => Number(row.dataset.slot))), [0, 1, 6]);
    assert.equal(await page.locator('#cs-new').isDisabled(), true, 'owned high slots count toward the lowered limit');
    assert.equal(await page.locator('.uo-login-surface').count(), 1, 'roster refresh must replace its DOM rather than stack panels');
    assert.ok(await page.locator('.uo-screen-heading').innerText().then((text) => text.includes('Creation limit: 2')));
    const bounds = await page.locator('.uo-login-surface').boundingBox();
    assert.ok(bounds.x >= -1 && bounds.x + bounds.width <= width + 1, 'roster fits the viewport');
    assert.equal(await page.locator('.uo-login-surface').evaluate((element) => globalThis.getComputedStyle(element).opacity), '1');
    await page.screenshot({ path: `${output}/roster-${width}.png` });
  }
  assert.deepEqual(errors, []);
  console.log(`[smoke:character-roster] ok: sparse selection, exact limits, retained slots, authoritative DOM; screenshots ${output}`);
} catch (error) {
  console.error('[smoke:character-roster] diagnostics', JSON.stringify({
    pending: [...pending.values()].map((request) => ({ ...request, elapsedMs: Date.now() - request.startedAt })),
    failed, body: await page?.locator('body').innerText().catch(() => ''),
  }));
  throw error;
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
