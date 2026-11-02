import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
// Read-only historical module injection records a genuine before/after browser
// reproduction without replacing a shared working-tree source file.
const baselinePosition = process.argv.includes('--baseline-position');
const baselineSource = baselinePosition
  ? execFileSync('git', ['show', 'HEAD:apps/client/src/net/nodeuo-modern.js'], { cwd: root, encoding: 'utf8' }) : null;
const output = fileURLToPath(new URL(`../.screenshots/movement-animation/${baselinePosition ? 'baseline-position/' : ''}`, import.meta.url));
// Only the asset boundary is controlled. The world Mobile, interpolation,
// animation state machine, equipment assembly and Pixi renderer are real.
// No public assets, generated graphics, dist files or runtime code are changed.
const fixture = `
import { Application, Container, Texture } from 'pixi.js';
import { MobileRenderer } from '/src/renderer/mobile-renderer.js';
import { Action } from '/src/renderer/mobile-animation.js';
import { world } from '/src/world/world.js';
import { assets } from '/src/assets/asset-manager.js';
import { audio } from '/src/managers/audio-manager.js';
import { GameScene } from '/src/scenes/game-scene.js';
import { net } from '/src/net/net-client.js';
import { walker } from '/src/managers/walker.js';
import { handleNodeUOJsonMessage, resetNodeUOModernState } from '/src/net/nodeuo-modern.js';
import { NodeUOEntityType, NodeUOWorldField, NodeUOJsonKind } from '@uo/nodeuo-protocol';

const app = new Application();
await app.init({ width: 640, height: 480, background: '#172126',
  preference: 'webgl', autoStart: false, sharedTicker: false, resolution: 1 });
document.body.append(app.canvas);
const parent = new Container(); app.stage.addChild(parent);
const renderer = new MobileRenderer(parent);
const textures = new Map();
const textureKeys = new WeakMap();
const bodies = [400, 500, 501];
let blockedBody = null;
let misses = 0;
let prefetches = 0;
for (const body of bodies) for (const group of [0, 2, 4, 5])
  for (let direction = 0; direction < 5; direction++) for (let frame = 0; frame < 6; frame++) {
    const canvas = document.createElement('canvas'); canvas.width = 42; canvas.height = 70;
    const ctx = canvas.getContext('2d');
    const phase = Math.sin(frame * Math.PI / 3);
    ctx.fillStyle = body === 400 ? '#e8bb8d' : body === 500 ? '#247ec1' : '#da6c32';
    if (body === 400) {
      ctx.fillRect(16, 2, 11, 12); ctx.fillRect(12, 15, 19, 27);
      ctx.fillRect(13 + phase * 6, 40, 7, 27); ctx.fillRect(24 - phase * 6, 40, 7, 27);
    } else if (body === 500) {
      ctx.fillRect(10, 16, 24, 23); ctx.beginPath(); ctx.moveTo(11, 36);
      ctx.lineTo(3 + phase * 5, 61); ctx.lineTo(37 + phase * 5, 61);
      ctx.lineTo(32, 36); ctx.fill();
    } else {
      ctx.fillRect(5 + phase * 5, 16, 7, 39); ctx.fillRect(32 + phase * 5, 16, 7, 39);
    }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(2 + frame * 6, direction + group % 3, 4, 3);
    const key = [body, group, direction, frame].join(':');
    const texture = Texture.from(canvas); textures.set(key, texture); textureKeys.set(texture, key);
  }
assets.mobileBodyInfo = () => ({ type: 'HUMAN' });
assets.mobileActionExists = (body, group, direction) => bodies.includes(body)
  && [0, 2, 4, 5].includes(group) && (direction == null || direction >= 0 && direction < 5);
assets.resolveEquipAnim = (_body, itemId) => ({ animBody: itemId === 0x1f03 ? 500 : 501, hue: 0 });
assets.mobileFrameTextureSync = (body, group, direction, frame) => {
  if (body === blockedBody) { misses++; return null; }
  const texture = textures.get([body, group, direction, ((frame % 6) + 6) % 6].join(':'));
  return texture ? { texture, w: 42, h: 70, cx: 21, cy: 0, frameCount: 6 } : null;
};
assets.prefetchMobileCycle = async () => { prefetches++; };
assets.isMobileBodyMetadataReady = () => true;
assets.ensureMobileBody = async () => true;
audio.play = () => {};
const mob = world.ensureMobile(0xca55);
Object.assign(mob, { name: 'Movement audit', body: 400, x: 100, y: 100, z: 0, isPlayer: true });
world.player = mob;
world.equipOnMobile(mob, 22, { serial: 0x40000001, itemId: 0x1f03, hue: 0 });
world.equipOnMobile(mob, 20, { serial: 0x40000002, itemId: 0x1515, hue: 0 });
let now = 1000;
renderer.update(0, now);
const sprite = renderer.sprites.get(mob.serial);
sprite._anim._idleFidgetIn = 1000;
const key = texture => textureKeys.get(texture) ?? 'missing';
const vectors = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
const states = [];
function capture() {
  return { action: sprite._anim.action, frame: sprite._anim.frame,
    direction: sprite._anim.direction, mirror: sprite._anim.mirror,
    body: key(sprite._sprite?.texture), robe: key(sprite._equipSprites.get(22)?.texture),
    cloak: key(sprite._equipSprites.get(20)?.texture),
    position: [sprite.container.x, sprite.container.y],
    pending: !!sprite._equipRefreshPending, staticFrame: sprite._anim._staticFrame };
}
function tick(frame, moving = true) {
  now += 1000 / 60;
  if (moving && frame % 12 === 0) {
    const direction = Math.floor(frame / 75) % 8;
    const [dx, dy] = vectors[direction];
    mob.direction = direction; mob.x += dx; mob.y += dy;
    mob.beginMoveStep(dx, dy, 0, 200, now, true);
    sprite.markMoving(now, true, 200);
  }
  sprite.tick(1 / 60, mob, true, false, now);
  // Render the real scene regularly while the deterministic simulation runs.
  parent.position.set(320 - sprite.container.x, 310 - sprite.container.y);
  if (frame % 12 === 0) app.renderer.render(app.stage);
  return capture();
}
function summarize(name, samples, startMisses, startPrefetches) {
  const windows = [];
  for (let offset = 0; offset < samples.length; offset += 60) {
    const window = samples.slice(offset, offset + 60);
    if (window.length < 60) continue;
    windows.push(Object.fromEntries(['body', 'robe', 'cloak'].map(layer =>
      [layer, new Set(window.map(sample => sample[layer])).size])));
  }
  return { name, seconds: samples.length / 60, misses: misses - startMisses,
    prefetches: prefetches - startPrefetches, windows,
    actions: [...new Set(samples.map(sample => sample.action))],
    facings: [...new Set(samples.map(sample => sample.direction + ':' + sample.mirror))],
    movedPositions: new Set(samples.map(sample => sample.position.join(':'))).size,
    first: samples[0], last: samples.at(-1), samples };
}
function run(name, { block = null, frames = 600, serverStatic = false } = {}) {
  blockedBody = block;
  const startMisses = misses, startPrefetches = prefetches;
  const samples = [];
  if (serverStatic) sprite.playAction(4, { oneShot: true, staticFrame: 0 });
  for (let frame = 0; frame < frames; frame++) samples.push(tick(frame));
  const report = summarize(name, samples, startMisses, startPrefetches);
  states.push(report);
  return report;
}
function runPrivatePosition() {
  blockedBody = null;
  walker.reset(); resetNodeUOModernState();
  mob.direction = 2;
  const scene = { _pendingMoves: new Map(), _mobiles: renderer };
  const requests = [];
  net.send = packet => {
    if (packet[0] !== 2) return true;
    const sequence = packet[2];
    requests.push({ sequence, kind: scene._pendingMoves.get(sequence)?.kind, direction: packet[1] });
    walker.onAck(sequence); scene._pendingMoves.delete(sequence);
    return true;
  };
  const transport = { sendNodeUOMessage() {} };
  let sequence = 1;
  let serverX = mob.x;
  function position(kind, direction) {
    handleNodeUOJsonMessage(transport, { feature: 'world.delta', kind, seq: sequence++,
      payload: { baseline: 91, entities: [{ serial: mob.serial, entityType: NodeUOEntityType.Mobile,
        mask: NodeUOWorldField.Position, x: serverX, y: mob.y, z: mob.z, map: 1, direction }] } });
  }
  position(NodeUOJsonKind.Snapshot, 2);
  const samples = [];
  const directionsAfterDelta = [];
  const startMisses = misses, startPrefetches = prefetches;
  for (let frame = 0; frame < 600; frame++) {
    now += 1000 / 60;
    // Native 0x02 input/0x22 ACK through actual _sendMove, followed by the
    // negotiated JSON world Position echo carrying the server's run bit.
    if (frame % 12 === 0) {
      const before = requests.length;
      GameScene.prototype._sendMove.call(scene, 2, true, Math.round(now));
      if (requests.length !== before) {
        serverX++;
        position(NodeUOJsonKind.Delta, 0x82);
        directionsAfterDelta.push(mob.direction);
      }
    }
    sprite.tick(1 / 60, mob, true, false, now);
    parent.position.set(320 - sprite.container.x, 310 - sprite.container.y);
    if (frame % 12 === 0) app.renderer.render(app.stage);
    samples.push(capture());
  }
  const report = { ...summarize('private-position-run-bit', samples, startMisses, startPrefetches),
    requests, directionsAfterDelta };
  states.push(report);
  return report;
}
globalThis.__movementAudit = { Action, run, runPrivatePosition, states, stop() {
  blockedBody = null;
  for (let frame = 0; frame < 60; frame++) tick(frame, false);
  app.renderer.render(app.stage);
  return capture();
}, recover() {
  blockedBody = null;
  for (let frame = 0; frame < 60; frame++) tick(frame);
  return capture();
} };
`;
const compiled = await build({ root, configFile: false, publicDir: false, logLevel: 'error',
  define: { __APP_VERSION__: JSON.stringify('movement-audit') },
  build: { write: false, minify: false, target: 'es2022', rolldownOptions: {
    input: 'virtual:movement-fixture', output: { entryFileNames: 'movement-fixture.js' },
  } },
  plugins: [{ name: 'movement-animation-fixture',
    resolveId(id) { if (id === 'virtual:movement-fixture') return '\0nodeuo-movement-fixture'; },
    load(id) { if (id === '\0nodeuo-movement-fixture') return fixture; },
  }, { name: 'movement-position-baseline', enforce: 'pre', load(id) {
    if (baselineSource && id.replaceAll('\\', '/').endsWith('/src/net/nodeuo-modern.js')) return baselineSource;
  } }],
});
const files = new Map((Array.isArray(compiled) ? compiled : [compiled]).flatMap(bundle => bundle.output)
  .map(entry => [`/${entry.fileName}`, entry.type === 'chunk' ? entry.code : entry.source]));
assert.ok(files.has('/movement-fixture.js'), 'in-memory movement fixture is missing');
// GameScene's light registry starts these optional metadata reads on import.
// The movement-only scene deliberately contains no world lights/statics.
files.set('/assets/lights.json', JSON.stringify({ lights: [] }));
files.set('/assets/tiledata.json', JSON.stringify({ land: [], statics: [] }));
const html = '<!doctype html><meta charset="utf-8"><title>Movement animation audit</title>'
  + '<style>body{margin:0;background:#172126}canvas{display:block}</style>'
  + '<script type="module" src="/movement-fixture.js"></script>';
const server = createServer((request, response) => {
  const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
  if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
  const body = pathname === '/' ? html : files.get(pathname);
  if (body == null) { console.error('[smoke:movement-animation] unexpected request', pathname); response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': pathname === '/' ? 'text/html; charset=utf-8'
    : pathname.endsWith('.json') ? 'application/json' : 'text/javascript; charset=utf-8',
    'cache-control': 'no-store' }); response.end(body);
});
let browser;
let page;
const errors = [];
const reports = [];
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!globalThis.__movementAudit, null, { timeout: 15_000 });
  reports.push(await page.evaluate(() => globalThis.__movementAudit.run('all-ready')));
  await page.screenshot({ path: `${output}/all-ready.png` });
  const idle = await page.evaluate(() => globalThis.__movementAudit.stop());
  reports.push(await page.evaluate(() => globalThis.__movementAudit.run('pending-cloak', { block: 501, frames: 660 })));
  await page.screenshot({ path: `${output}/pending-cloak.png` });
  const recovered = await page.evaluate(() => globalThis.__movementAudit.recover());
  const idleAfterPending = await page.evaluate(() => globalThis.__movementAudit.stop());
  reports.push(await page.evaluate(() => globalThis.__movementAudit.runPrivatePosition()));
  await page.screenshot({ path: `${output}/private-position-run-bit.png` });
  await page.evaluate(() => globalThis.__movementAudit.stop());
  reports.push(await page.evaluate(() => globalThis.__movementAudit.run('server-static-pose', { serverStatic: true })));
  await page.screenshot({ path: `${output}/server-static-pose.png` });
  const diagnostics = { reports, idle, recovered, idleAfterPending, errors };
  await writeFile(`${output}/report.json`, JSON.stringify(diagnostics, null, 2));
  for (const { samples: _samples, ...report } of reports) console.log('[smoke:movement-animation]', JSON.stringify(report));
  console.log('[smoke:movement-animation] stop/recovery', JSON.stringify({ idle, recovered, idleAfterPending }));
  assert.deepEqual(errors, [], 'browser must not report renderer/runtime errors');
  assert.equal(idle.action, 'idle', 'released movement must return to Idle');
  assert.equal(idleAfterPending.action, 'idle', 'released movement must return to Idle after pending equipment');
  const privatePosition = reports.find(report => report.name === 'private-position-run-bit');
  assert.ok(privatePosition.directionsAfterDelta.every(direction => direction === 2),
    'private Position must preserve normalized facing after every server run-bit echo');
  assert.ok(privatePosition.requests.filter(request => request.kind === 'walk').length >= 45,
    'actual _sendMove must keep predicting steps after private Position run-bit echoes');
  assert.deepEqual(privatePosition.actions, ['run'], 'private Position echoes must not turn continuous movement into Idle');
  assert.ok(privatePosition.windows.every(window => window.body >= 4 && window.robe >= 4),
    'private Position echoes must preserve body and equipment animation every second');
  for (const report of reports.slice(0, 2)) {
    assert.deepEqual(report.actions, ['run'], `${report.name}: Run must remain active throughout continuous movement`);
    assert.equal(report.facings.length, 8, `${report.name}: all eight facings must be exercised`);
    assert.ok(report.movedPositions > 100, `${report.name}: actual interpolated positions must change`);
    assert.ok(report.windows.every(window => window.body >= 4), `${report.name}: body must keep animating every second`);
    assert.ok(report.windows.every(window => window.robe >= 4), `${report.name}: available robe must keep animating every second`);
    if (report.name === 'all-ready') {
      assert.ok(report.windows.every(window => window.cloak >= 4), 'all-ready: cloak must keep animating every second');
    } else {
      assert.ok(report.misses >= 600 && report.prefetches >= 600, 'pending layer must be unavailable and retried for over ten simulated seconds');
    }
  }
  const staticPose = reports.find(report => report.name === 'server-static-pose');
  assert.deepEqual(staticPose.actions, ['run'], 'movement must interrupt a server static pose');
  assert.ok(staticPose.windows.every(window => window.body >= 4 && window.robe >= 4 && window.cloak >= 4),
    'movement after a server static pose must animate every available layer');
  console.log(`[smoke:movement-animation] ok; report/screenshots ${output}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
