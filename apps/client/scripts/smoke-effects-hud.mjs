// Render real Pixi controls and exported local game art without logging in.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { buffAdd, mobileUpdate, deathStatus } from '@uo/protocol';

const client = resolve(import.meta.dirname, '..');
const out = resolve(client, '../../artifacts/effects-hud');
const mode = process.argv.includes('--originals') ? 'originals' : 'classic';
const messages = [
  { icon: 0x418, name: 'bless', duration: 143 },
  { icon: 0x40e, name: 'poison', kind: 'debuff', duration: 19 },
  { icon: 0x40b, name: 'polymorph', duration: 0 },
  { icon: 0x407, name: 'magic-reflection', duration: 78 },
].map(info => [...buffAdd({ serial: 1, ...info })]);
await mkdir(out, { recursive: true });
const server = await createServer({ root: client, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/?runtimeAudit=1&graphicsVersion=' + mode,
    { waitUntil: 'commit' });
  await page.waitForFunction(() => globalThis.__uo?.gc?.scene != null, undefined, { timeout: 60000 });
  const result = await page.evaluate(async packets => {
    const { gc, net, world } = globalThis.__uo;
    const { assets } = await import('/src/assets/asset-manager.js');
    const { bus } = await import('/src/core/event-bus.js');
    const { PaperdollGump } = await import('/src/ui/gumps/paperdoll-gump.js');
    const { BuffGump } = await import('/src/ui/gumps/buff-gump.js');
    const { decodeBuffDebuff } = await import('/src/net/incoming.js');
    const { DeathScreen } = await import('/src/renderer/death-screen.js');
    net.send = () => {};
    await assets.init();
    const player = world.player = Object.assign(world.ensureMobile(1), {
      name: 'admin', body: 400, isPlayer: true, x: 1461, y: 1695, map: 0, direction: 3, notoriety: 1,
    });
    world.equipOnMobile(player, 21, { serial: 0x40000001, itemId: 0xe75, hue: 0 });
    world.equipOnMobile(player, 20, { serial: 0x40000002, itemId: 0x1515, hue: 0x15 });
    for (const packet of packets) bus.emit('buff:add', decodeBuffDebuff(Uint8Array.from(packet)));
    const doll = new PaperdollGump(1, { classicView: true });
    const panel = new BuffGump();
    doll.setPosition(14, 14);
    panel.setPosition(295, 64);
    const Container = gc.ui.constructor;
    const Graphics = panel._frame.constructor;
    const stage = new Container();
    stage.addChild(new Graphics().rect(0, 0, 548, 352).fill(0x101921), doll.node, panel.node);
    gc.app.stage.addChild(stage);
    await document.fonts.ready;
    await new Promise(resolve => setTimeout(resolve, 1250));
    const data = gc.app.renderer.extract.canvas({ target: stage, resolution: 1 }).toDataURL();
    gc.app.stage.removeChild(stage);
    const death = new DeathScreen({ stage: gc.ui, layers: [gc.world, gc.worldOverlay] });
    const filters = () => gc.world.filters?.includes(death._filter) && gc.worldOverlay.filters?.includes(death._filter);
    bus.emit('player:ghost', { dead: true });
    const grey = filters() && !gc.ui.filters?.includes(death._filter);
    bus.emit('player:ghost', { dead: false });
    const restored = !filters() && death._dom.style.display === 'none';
    death.destroy();
    const result = { data, grey, restored, mode: assets.graphicsVersion, count: panel._icons.size,
      gearTop: doll._viewToggle.y, statusBottom: Math.max(...doll._sideButtons.map(b => b.y + b.height)),
      rows: [...panel._icons.values()].map(row => [row.name._cachedText, row.harmful, row.time._cachedText]) };
    panel.dispose();
    doll.dispose();
    stage.destroy({ children: true });
    bus.emit('buff:clear');
    return result;
  }, messages);
  const { data, ...summary } = result;
  await writeFile(resolve(out, mode + '.png'), Buffer.from(data.split(',')[1], 'base64'));
  console.log(summary);
  assert.equal(summary.count, 4);
  assert.equal(summary.rows[1][1], true);
  assert.equal(summary.rows[2][2], '');
  assert.equal(summary.mode, mode);
  assert.ok(summary.gearTop > summary.statusBottom || summary.gearTop + 24 < 44);
  assert.ok(summary.grey && summary.restored);
  if (process.argv.includes('--world')) {
    const clip = await page.evaluate(async () => {
      const { gc, world } = globalThis.__uo;
      const { profile } = await import('/src/managers/profile-manager.js');
      const { GameScene } = await gc.scene._prepareWorld();
      world.mapId = 0;
      world.lightLevel = 0;
      world.lastLightPacketAt = Date.now();
      await gc.setScene(new GameScene(gc));
      profile.set('graphics.dynamicResolution', false);
      const { camera } = globalThis.__uo;
      camera.setUserSize(960, 610);
      camera.setZoom(1.72);
      gc.scene.resize(innerWidth, innerHeight);
      return { x: Math.round(camera.viewX + camera.viewW / 2) - 145,
        y: Math.round(camera.viewY + camera.viewH / 2) - 196, width: 290, height: 258 };
    });
    await page.waitForFunction(() => {
      const { gc } = globalThis.__uo;
      return gc.scene._tiles.diagnosticsSnapshot().readyChunks > 0
        && gc.scene._mobiles.sprites.get(1)?._equipSprites.has(20);
    }, undefined, { timeout: 45000 });
    for (const [phase, body] of [['human', 400], ['horse', 0xc8], ['ghost', 402], ['alive', 400]]) {
      const update = mobileUpdate({ serial: 1, body, hue: 0, flags: 0, x: 1461, y: 1695, z: 0, direction: 3 });
      const run = body === 402 ? [deathStatus(0), update, deathStatus(2)] : [update];
      await page.evaluate(bytes => {
        const { net } = globalThis.__uo;
        for (const packet of bytes) net._handlers.get(packet[0])(Uint8Array.from(packet));
      }, run.map(p => [...p]));
      await page.waitForFunction(body => {
        const { gc, world } = globalThis.__uo;
        const visual = gc.scene._mobiles.sprites.get(1);
        const screen = gc.scene._deathScreen;
        const tiles = gc.scene._tiles.diagnosticsSnapshot();
        return visual?._anim.body === body && visual._wearer === body && visual._sprite.visible
          && !!visual._equipSprites.get(20)?.visible === (body === 400)
          && tiles.readyChunks > 0 && !tiles.queuedChunks && !tiles.activePopulates
          && world.playerGhost === (body === 402) && screen._active === world.playerGhost && !screen._banner.visible;
      }, body, { timeout: 45000 });
      // The Pixi frame is submitted after the tick that updates the scene.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.screenshot({ path: resolve(out, mode + '-' + phase + '.png'), clip });
      console.log('World appearance verified', phase);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
