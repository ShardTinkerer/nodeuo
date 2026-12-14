import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { NodeUONpcDialogMessage } from '@uo/nodeuo-protocol';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { MOUNT_INFO_BY_ITEM } from '../src/shared/mount-data.js';
import { originalTribalPaintReferenceBody } from '../src/assets/originals-creature-animations.js';

const client = resolve(import.meta.dirname, '..');
const [prefixArgument, ...bodyArguments] = process.argv.slice(2);
const mounted = bodyArguments[0] === '--mount';
const dialogue = bodyArguments[0] === '--dialogue';
const eodon = bodyArguments[0] === '--eodon';
const sea = bodyArguments[0] === '--sea';
const bodies = (mounted || dialogue || eodon || sea ? bodyArguments.slice(1) : bodyArguments).map(Number);
assert.ok(prefixArgument && bodies.length >= 1 && bodies.length <= 4 && new Set(bodies).size === bodies.length
  && (!dialogue || bodies.length === 1) && bodies.every(body => Number.isInteger(body) && body > 0 && body <= 65535),
'Pass an output prefix and one to four published mob body IDs.');
const prefix = resolve(prefixArgument);
const index = JSON.parse(await readFile(resolve(client, 'public/custom/nodeuo-originals/index.json'), 'utf8'));
const scopes = bodies.map(body => {
  const scope = index.creatureAnimations?.[body];
  assert.ok(scope?.actions, `Missing Originals scope for body ${body}`);
  const mount = mounted ? [...MOUNT_INFO_BY_ITEM.values()].find(entry => entry.body === body) : undefined;
  assert.ok(!mounted || mount, `Missing a mount item for body ${body}`);
  return { body, mount, tribalPaint: Boolean(originalTribalPaintReferenceBody(body)), ...scope };
});

await mkdir(dirname(prefix), { recursive: true });
const temp = await realpath(tmpdir());
const cache = await mkdtemp(resolve(temp, 'nodeuo-originals-mob-capture-'));
let server;
let browser;
try {
  server = await createServer({ root: client, cacheDir: cache,
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 920 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${address.port}/?runtimeAudit=1&graphicsVersion=originals`,
    { waitUntil: 'commit', timeout: 90_000 });
  await page.waitForFunction(() => Boolean(globalThis.__uo?.gc?.scene), undefined, { timeout: 120_000 })
    .catch(error => { throw new Error(`The client did not start: ${errors.join('; ')}`, { cause: error }); });
  const summary = await page.evaluate(async ({ group, eodon, sea }) => {
    const [{ assets }, { profile }, { resolveRenderableGroup }, { bus }] = await Promise.all([
      import('/src/assets/asset-manager.js'), import('/src/managers/profile-manager.js'),
      import('/src/renderer/mobile-animation.js'), import('/src/core/event-bus.js'),
    ]);
    const { gc, net, world } = globalThis.__uo;
    const aquatic = sea || group.every(scope => ['SEA', 'SEAMONSTER'].includes(scope.type));
    const mounted = Boolean(group[0].mount);
    const position = eodon ? { x: 719, y: 1863, z: 40, map: 5, direction: 3 }
      : mounted ? { x: 1459, y: 1697, z: 2, map: 0, direction: 5 }
      : aquatic ? { x: 1449, y: 1811, z: 0, map: 0, direction: 4 }
      : { x: 1461, y: 1695, z: 2, map: 0, direction: 3 };
    const player = Object.assign(world.ensureMobile(0xca53), position,
      { body: 400, name: 'admin', hue: 0, isPlayer: true, notoriety: 1 });
    const serials = group.map((scope, index) => {
      const serial = (mounted ? 0xca53 : 0xca54) + index;
      const distance = mounted ? 2 * index : eodon ? index * 3 + 2 : index * 2 + 2;
      if (mounted) {
        const rider = Object.assign(world.ensureMobile(serial), position, {
          x: position.x + distance, y: position.y - distance, body: 400 + (index % 2),
          name: scope.name, hue: 0, notoriety: 1, isPlayer: index === 0,
        });
        world.equipOnMobile(rider, 25, { serial: 0x4000ca60 + index, itemId: scope.mount.itemId,
          hue: scope.authoredHue ?? 0 });
        return serial;
      }
      const placement = aquatic ? { x: 1461 + index, y: 1811 + distance, z: -5 }
        : { x: position.x - distance, y: position.y + distance };
      const creature = Object.assign(world.ensureMobile(serial), position, placement, {
        body: scope.variantOf?.body ?? scope.body, definitionId: scope.variantOf?.definitionId,
        name: scope.name, hue: scope.authoredHue ?? 0, notoriety: 3,
      });
      if (scope.tribalPaint) {
        world.equipOnMobile(creature, 19, { serial: 0x4000ca60 + index, itemId: 5198, hue: 0 });
      }
      return serial;
    });
    world.player = player;
    world.mapId = player.map;
    world.lightLevel = 0;
    world.lastLightPacketAt = Date.now();
    net.send = () => {};
    await assets.init();
    await Promise.all(group.map(({ body }) => assets.ensureMobileBody(body)));
    const data = [];
    for (const { body, actions, actionAliases = {} } of group) {
      let verifiedFrames = 0;
      let verifiedTextures = 0;
      for (const [actionKey, { dirs }] of Object.entries(actions)) {
        const action = Number(actionKey);
        for (const [directionKey, rows] of Object.entries(dirs)) {
          const direction = Number(directionKey);
          const present = rows.flatMap((row, phase) => row ? [{ row, phase }] : []);
          for (const { row, phase } of present) {
            const chosen = assets._mobileFrameMeta(body, action, direction, phase);
            if (chosen?.realBody !== body || chosen.meta.customFile !== row.file || chosen.frameCount !== rows.length) {
              throw new Error(`Unexpected art for mob ${body}/${action}/${direction}/${phase}`);
            }
            verifiedFrames++;
          }
          if (present.length) {
            const { row, phase } = present[Math.floor(present.length / 2)];
            const loaded = await assets.mobileFrameTexture(body, action, direction, phase);
            if (loaded?.texture?.source?.resolution !== 4 || loaded.texture._uoGfxV2File !== row.file
              || loaded.w !== row.w || loaded.h !== row.h || loaded.cx !== row.cx || loaded.cy !== row.cy) {
              throw new Error(`Incorrect texture for mob ${body}/${action}/${direction}`);
            }
            verifiedTextures++;
          }
        }
      }
      let verifiedAliasFrames = 0;
      for (const [logicalAction, sourceAction] of Object.entries(actionAliases)) {
        for (const [direction, rows] of Object.entries(actions[sourceAction].dirs)) {
          for (const [phase, row] of rows.entries()) {
            if (!row) continue;
            const chosen = assets._mobileFrameMeta(body, Number(logicalAction), Number(direction), phase);
            if (chosen?.meta.customFile !== row.file) {
              throw new Error(`Incorrect action alias for mob ${body}/${logicalAction}/${direction}/${phase}`);
            }
            verifiedAliasFrames++;
          }
        }
      }
      data.push({ body, verifiedFrames, verifiedTextures, verifiedAliasFrames });
    }
    const mountPlans = mounted ? group.map(({ body, actions, actionAliases = {}, mount }) => {
      const direction = 2; // The fixture puts each rider on the same westward path.
      const clips = {};
      for (const action of ['idle', 'run']) {
        const logicalGroup = resolveRenderableGroup(body, action, { run: action === 'run' }, direction);
        const groupId = actionAliases[logicalGroup] ?? logicalGroup;
        const frames = actions[groupId]?.dirs[direction];
        if (!frames?.length) throw new Error(`No authored mount ${action} clip for body ${body}`);
        clips[action] = { group: groupId, files: frames.map(row => row?.file) };
      }
      return { body, direction, offset: mount.riderOffsetY, ...clips };
    }) : [];
    for (const { body, direction, idle, run } of mountPlans) {
      for (const { group, files } of [idle, run]) {
        for (const [phase, file] of files.entries()) {
          if (file) await assets.mobileFrameTexture(body, group, direction, phase);
        }
      }
    }

    // Load the clips before streaming terrain so the two checks can each use
    // the browser's image request pool even during a local asset build.
    const { GameScene } = await gc.scene._prepareWorld();
    await gc.setScene(new GameScene(gc));
    profile.set('graphics.dynamicResolution', false);
    const camera = globalThis.__uo.camera;
    camera.setUserSize(1320, 800);
    camera.setZoom(eodon ? 1.36 : mounted ? 1.72 : aquatic ? 1.25 : group.length === 4 ? 1.24 : 1.52);
    gc.scene.resize(innerWidth, innerHeight);
    globalThis.__originalsCapture = { assets, bus, serials, resolveRenderableGroup, mountPlans };
    return data;
  }, { group: scopes, eodon, sea });

  await page.waitForFunction(() => {
    const { gc } = globalThis.__uo;
    const { serials } = globalThis.__originalsCapture;
    const tiles = gc.scene._tiles.diagnosticsSnapshot();
    return tiles.readyChunks > 0 && !tiles.queuedChunks && !tiles.activePopulates && !tiles.queuedItems
      && serials.every(serial => gc.scene._mobiles.sprites.get(serial)?._sprite?.visible);
  }, undefined, { timeout: 150_000 }).catch(async error => {
    const observed = await page.evaluate(() => {
      const { gc } = globalThis.__uo;
      const { serials } = globalThis.__originalsCapture;
      return { terrain: gc.scene._tiles.diagnosticsSnapshot(),
        visibility: serials.map(serial => Boolean(gc.scene._mobiles.sprites.get(serial)?._sprite?.visible)) };
    });
    throw new Error(`The world view did not settle: ${JSON.stringify(observed)}`, { cause: error });
  });
  if (eodon) await page.evaluate(() => {
    const { world } = globalThis.__uo;
    const { assets, serials } = globalThis.__originalsCapture;
    for (const serial of [world.player.serial, ...serials]) {
      const mobile = world.mobiles.get(serial);
      const land = assets.landAt(mobile.x, mobile.y, 5);
      if (land) mobile.z = land.z;
    }
  });

  async function capture(actionName, phaseRatio, explicitGroup) {
    const selected = await page.evaluate(async ({ actionName, phaseRatio, bodies, explicitGroup }) => {
      const { assets, bus, serials, resolveRenderableGroup } = globalThis.__originalsCapture;
      const { gc } = globalThis.__uo;
      return Promise.all(bodies.map(async (body, index) => {
        const direction = gc.scene._mobiles.sprites.get(serials[index])?._anim?.direction;
        const group = explicitGroup ?? resolveRenderableGroup(body, actionName, null, direction);
        const count = assets._mobileFrameMeta(body, group, direction, 0)?.frameCount ?? 0;
        if (!count) throw new Error(`No rendered ${actionName} on mob ${body}`);
        const phase = Math.round((count - 1) * phaseRatio);
        const result = await assets.mobileFrameTexture(body, group, direction, phase);
        bus.emit('anim:custom', { serial: serials[index], action: group, staticFrame: phase, delay: 1_000 });
        return result?.texture?._uoGfxV2File;
      }));
    }, { actionName, phaseRatio, bodies, explicitGroup });
    assert.ok(selected.every(Boolean));
    await page.waitForFunction(files => {
      const { gc, world } = globalThis.__uo;
      const { serials } = globalThis.__originalsCapture;
      return files.every((file, index) => {
        const mobile = gc.scene._mobiles.sprites.get(serials[index]);
        if (mobile?._sprite?.texture?._uoGfxV2File !== file) return false;
        if (!world.mobiles.get(serials[index])?.equipment?.has(19)) return true;
        return mobile._equipSprites.get(19)?.texture?._uoGfxV2File?.includes('/equipment-556/');
      });
    }, selected, { timeout: 12_000 });
    await page.screenshot({ path: `${prefix}-${actionName}.png`, animations: 'disabled', caret: 'hide',
      style: '#uo-cmd-panel { display: none !important; }' });
    return selected;
  }

  if (dialogue) {
    const appearance = await page.evaluate(({ body, name, variantOf, authoredHue, open }) => {
      const { assets, bus, serials, resolveRenderableGroup } = globalThis.__originalsCapture;
      const group = resolveRenderableGroup(body, 'idle', null, 0);
      const expected = assets._mobileFrameMeta(body, group, 0, 0).meta.customFile;
      const resolved = assets.mobileDefinitionArtBody(variantOf?.body ?? body, variantOf?.definitionId);
      if (resolved !== body) throw new Error(`Incorrect definition-specific appearance for ${name}`);
      bus.emit('nodeuo:npc-dialog', { kind: open, requestId: 1, payload: {
        npcSerial: serials[0], name, portrait: { body: variantOf?.body ?? body, definitionId: variantOf?.definitionId,
          hue: authoredHue ?? 0, equipment: [] }, dialogue: { text: `${name} regards you expectantly.` }, actions: [],
      } });
      return { body, name, file: expected };
    }, { ...scopes[0], open: NodeUONpcDialogMessage.Open });
    await page.waitForSelector('[data-vn-npc] canvas.uo-vn-portrait--creature', { timeout: 15_000 });
    await page.waitForSelector('.uo-vn-artwork--ready', { timeout: 15_000 });
    assert.ok(appearance.file?.includes(`/${String(appearance.body).padStart(4, '0')}-`));
    await page.screenshot({ path: `${prefix}-dialogue.png`, animations: 'disabled', caret: 'hide',
      style: '#uo-cmd-panel { display: none !important; }' });
    await writeFile(`${prefix}-proof.json`, JSON.stringify({ scopes: summary, appearance }, null, 2) + '\n');
  } else if (mounted) {
    async function mountedCapture(action) {
      const handle = await page.waitForFunction(action => {
        const { serials, mountPlans } = globalThis.__originalsCapture;
        const { gc } = globalThis.__uo;
        const captures = mountPlans.map((plan, index) => {
          const rendered = gc.scene._mobiles.sprites.get(serials[index]);
          const file = rendered?._mountSprite?.texture?._uoGfxV2File;
          if (!file || !plan[action].files.includes(file) || rendered._mountBody !== plan.body
            || rendered._mountAnim.action !== action || rendered._anim.action !== action
            || rendered._riderOffsetY !== plan.offset || rendered._sprite.position.y !== plan.offset
            || rendered._mountSprite.position.y !== 0 || !rendered._mountSprite.visible) return null;
          return { body: plan.body, action, group: plan[action].group, file, riderOffset: plan.offset };
        });
        return captures.every(Boolean) && captures;
      }, action, { timeout: 20_000 });
      await page.screenshot({ path: `${prefix}-${action}.png`, animations: 'disabled', caret: 'hide',
        style: '#uo-cmd-panel { display: none !important; }' });
      return handle.jsonValue();
    }

    const idle = await mountedCapture('idle');
    await page.evaluate(() => {
      const { serials } = globalThis.__originalsCapture;
      const { world } = globalThis.__uo;
      const now = performance.now();
      for (const serial of serials) {
        const rider = world.ensureMobile(serial);
        rider.x--;
        rider.y++;
        rider.beginMoveStep(-1, 1, 0, 3_200, now, true);
      }
    });
    const run = await mountedCapture('run');
    await writeFile(`${prefix}-proof.json`, JSON.stringify({ scopes: summary, idle, run }, null, 2) + '\n');
  } else {
    const poses = {};
    async function record(action, phase, group) {
      poses[action] = await capture(action, phase, group);
    }
    await record('idle', 0);
    await record('walk', .25);
    if (bodies.every(body => body === 402 || body === 403)) {
      await record('run', .5);
    } else {
      await record('attack', .625);
      await record('die1', 1);
    }
    if (scopes.every(({ body, actions, flags, type }) => actions[19]
      && ((flags & 8) !== 0 || (type === 'MONSTER' && actions[20] && actions[21])
        || body === 1409 || body === 1553))) {
      await record('flight', .5, 19);
      if (scopes.every(({ actions }) => actions[21])) await record('land', .7, 21);
    }
    assert.deepEqual(errors, []);
    await writeFile(`${prefix}-proof.json`, JSON.stringify({ scopes: summary, poses }, null, 2) + '\n');
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ prefix, scopes: summary }));
} finally {
  await browser?.close();
  await server?.close();
  if (dirname(await realpath(cache)) === temp) await rm(cache, { force: true, recursive: true });
}
