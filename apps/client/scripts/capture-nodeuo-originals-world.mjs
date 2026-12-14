import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import sirv from 'sirv';
import { ORIGINALS_FILE as originalsArt } from '../src/assets/original-art-index.js';

const run = promisify(execFile);
const client = resolve(import.meta.dirname, '..');
const repo = resolve(client, '../..');
const validationBuild = process.argv.includes('--validate-only') && process.env.NODEUO_ORIGINALS_VALIDATION_DIST;
const dist = validationBuild ? resolve(repo, validationBuild) : resolve(client, 'dist');
const publicRoot = resolve(client, 'public');
const indexUrl = '/custom/nodeuo-originals/index.json';
const indexPath = resolve(publicRoot, indexUrl.slice(1));
const output = resolve(repo, 'artifacts/nodeuo-originals-world/final-world.png');
const position = { x: 1845, y: 2748, z: 0, map: 1 };
const actors = [
  { serial: 0xca53, body: 400, name: 'Aldren', direction: 4, ...position },
  { serial: 0xca54, body: 290, direction: 5, ...position, x: 1847, y: 2749 },
  { serial: 0xca55, body: 217, direction: 4, ...position, x: 1844, y: 2750 },
];
const equipment = [
  { id: 0x1517, layer: 5 }, { id: 0x152e, layer: 4 }, { id: 0x170b, layer: 3 }, { id: 0x203b, layer: 11 },
];
const scenery = [
  { serial: 0x4000ca50, artId: 0x0e3c, ...position, x: 1848, y: 2748 },
  { serial: 0x4000ca51, artId: 0x0e77, ...position, x: 1848, y: 2747 },
  { serial: 0x4000ca52, artId: 0x0a22, ...position, x: 1847, y: 2747 },
];
const digest = data => createHash('sha256').update(data).digest('hex');

async function requirePublishedCatalog() {
  const audit = resolve(repo, 'tools/content/audit-nodeuo-originals-coverage.mjs');
  const command = [audit, '--require-published-files'];
  let stdout;
  try {
    ({ stdout } = await run(process.execPath, command, { cwd: repo, maxBuffer: 4 * 1024 * 1024 }));
  } catch (error) {
    let report;
    try { report = JSON.parse(error.stdout); } catch { /* audit failed before producing totals */ }
    if (report?.status === 'incomplete') throw new Error(`Originals catalog is incomplete (${report.totalPublished} of ${report.totalRequired} published, ${report.remaining} remaining). No screenshot was saved.`, { cause: error });
    throw new Error(`Published Originals coverage audit failed. ${error.stderr?.trim() || error.message}`, { cause: error });
  }
  const report = JSON.parse(stdout);
  if (report.status !== 'catalog-covered' || report.remaining !== 0 || report.totalPublished !== report.totalRequired)
    throw new Error('Published Originals coverage audit did not confirm the full catalog');
  return report;
}

async function serveScene(index) {
  const serveBuilt = sirv(dist, { dev: true, etag: true });
  const servePublic = sirv(publicRoot, { dev: true, etag: true });
  const notFound = (_, response) => { response.writeHead(404); response.end(); };
  const server = createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return notFound(request, response);
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    if (pathname === indexUrl) {
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return response.end(request.method === 'HEAD' ? undefined : index);
    }
    const publicFile = () => servePublic(request, response, () => notFound(request, response));
    if (pathname.startsWith('/custom/nodeuo-originals/')) return publicFile();
    return serveBuilt(request, response, publicFile);
  });
  await new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', accept);
  });
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

async function enterScene(page) {
  await page.evaluate(async ({ actors, scenery, equipment }) => {
    const loadModule = prefix => {
      const path = performance.getEntriesByType('resource').find(entry =>
        new URL(entry.name).pathname.startsWith(`/assets/${prefix}-`))?.name;
      if (!path) throw new Error(`Could not locate compiled ${prefix} chunk`);
      return import(path);
    };
    const { gc, net, world } = globalThis.__uo;
    const [assetModule, profileModule] = await Promise.all([loadModule('asset-manager'), loadModule('profile-manager')]);
    const assets = Object.values(assetModule).find(value => typeof value?.staticTexture === 'function');
    const profile = Object.values(profileModule).find(value => value?.get && value?.set);
    if (!assets || !profile) throw new Error('Compiled client services unavailable');
    const calls = new Map();
    for (const method of ['landTexture', 'landTextureSync', 'staticTexture', 'staticTextureSync', 'texmapTexture',
      'mobileFrameTexture', 'mobileFrameTextureSync']) {
      const original = assets[method];
      if (typeof original !== 'function') throw new Error(`Missing asset resolver ${method}`);
      assets[method] = function (...args) {
        const remember = value => {
          const texture = value?.texture ?? value;
          if (texture) {
            const kind = method.replace(/(?:Frame)?Texture(?:Sync)?$/, '');
            const key = args.join(':');
            const file = texture._uoGfxV2File ?? null;
            calls.set(`${kind}:${key}:${file}`, { kind, key, file });
          }
          return value;
        };
        const result = original.apply(this, args);
        return typeof result?.then === 'function' ? result.then(remember) : remember(result);
      };
    }
    net.send = () => {};
    for (const [i, data] of actors.entries()) Object.assign(world.ensureMobile(data.serial), {
      ...data, bodyId: data.body, isPlayer: i === 0,
    });
    world.player = world.mobiles.get(actors[0].serial);
    for (const [i, { id, layer }] of equipment.entries())
      world.equipOnMobile(world.player, layer, { serial: 0x4000ca60 + i, itemId: id, hue: 0 });
    for (const item of scenery) Object.assign(world.ensureItem(item.serial), { ...item, itemId: item.artId });
    world.mapId = actors[0].map;
    world.lightLevel = 0;
    world.lastLightPacketAt = Date.now();
    const { GameScene } = await gc.scene._prepareWorld();
    await gc.setScene(new GameScene(gc));
    profile.set('graphics.dynamicResolution', false);
    profile.set('nameOverhead.bitfield', 0);
    profile.set('nameOverhead.showOwn', false);
    const camera = globalThis.__uo.camera;
    camera.setUserSize(1408, 820);
    camera.setZoom(1.25);
    gc.scene.resize(innerWidth, innerHeight);
    gc.ui.visible = false;
    globalThis.__originalsWorldCheck = { calls, assets };
  }, { actors, scenery, equipment });
}

async function sampleScene(page) {
  return page.evaluate(({ actors, scenery, equipment }) => {
    const { gc, camera } = globalThis.__uo;
    const { calls, assets } = globalThis.__originalsWorldCheck;
    const worldArt = [];
    const push = (kind, key, texture) => worldArt.push({ kind, key, file: texture?._uoGfxV2File ?? null });
    const visit = node => {
      if (node.visible === false || node.renderable === false || node.alpha === 0) return;
      if (['land', 'static', 'land-mesh', 'land-fallback'].includes(node._uoKind))
        push(node._uoKind, `${node._worldX},${node._worldY},${node._worldZ}`, node.texture);
      for (const child of node.children ?? []) visit(child);
    };
    visit(gc.scene._worldLayer);
    const fixtureActors = actors.map(({ serial, body }) => {
      const sprite = gc.scene._mobiles.sprites.get(serial)?._sprite;
      const visible = Boolean(sprite?.visible && sprite.parent?.visible);
      push('actor', String(body), visible ? sprite.texture : null);
      return { body, visible, file: sprite?.texture?._uoGfxV2File ?? null };
    });
    const fixtureScenery = scenery.map(({ serial, artId }) => {
      const sprite = gc.scene._tiles.items.get(serial)?.sprite;
      const visible = Boolean(sprite?.visible && sprite.parent?.visible);
      push('scenery', String(artId), visible ? sprite.texture : null);
      return { artId, visible, file: sprite?.texture?._uoGfxV2File ?? null };
    });
    const fitted = gc.scene._mobiles.sprites.get(actors[0].serial)?._equipSprites;
    const fixtureEquipment = equipment.map(({ id, layer }) => {
      const sprite = fitted?.get(layer);
      const visible = Boolean(sprite?.visible && sprite.parent?.visible);
      push('equipment', String(id), visible ? sprite.texture : null);
      return { id, layer, visible, file: sprite?.texture?._uoGfxV2File ?? null };
    });
    const x = Math.max(0, camera.viewX), y = Math.max(0, camera.viewY);
    const clip = { x, y, width: Math.min(camera.viewW, innerWidth - x), height: Math.min(camera.viewH, innerHeight - y) };
    return { graphicsVersion: assets.graphicsVersion, packSchema: assets._originalArt?.schemaVersion,
      chunks: gc.scene._tiles.diagnosticsSnapshot().readyChunks, calls: [...calls.values()],
      worldArt, actors: fixtureActors, scenery: fixtureScenery, equipment: fixtureEquipment, clip };
  }, { actors, scenery, equipment });
}

async function inspectScene(origin, validateOnly, catalogCounts) {
  const channel = process.env.NODEUO_ORIGINALS_BROWSER ?? (process.platform === 'win32' ? 'msedge' : null);
  const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}),
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 980 } });
    const errors = [], failedArt = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      const pathname = new URL(response.url()).pathname;
      if (originalsArt.test(pathname) && (!response.ok() || !response.headers()['content-type']?.startsWith('image/')))
        failedArt.push({ pathname, status: response.status() });
    });
    await page.addInitScript(() => performance.setResourceTimingBufferSize(20_000));
    await page.goto(`${origin}/?runtimeAudit=1&graphicsVersion=originals`, { waitUntil: 'commit', timeout: 60_000 });
    await page.waitForFunction(() => Boolean(globalThis.__uo?.gc), null, { timeout: 60_000 });
    await enterScene(page);
    await page.waitForFunction(() => {
      const state = globalThis.__uo.gc.scene._tiles.diagnosticsSnapshot();
      return state.readyChunks > 0 && state.queuedChunks === 0 && state.activePopulates === 0 && state.queuedItems === 0;
    }, null, { timeout: 90_000 });
    await page.waitForTimeout(800);
    const scene = await sampleScene(page);
    const samples = [...scene.calls, ...scene.worldArt];
    const fallback = samples.filter(({ file }) => !originalsArt.test(file ?? ''));
    const counts = {};
    for (const { kind, file } of samples) {
      counts[kind] ??= { authored: 0, fallback: 0 };
      counts[kind][originalsArt.test(file ?? '') ? 'authored' : 'fallback']++;
    }
    const fallbackFiles = [...new Set(fallback.map(({ file }) => file).filter(Boolean))].sort();
    const result = { map: position, graphicsVersion: scene.graphicsVersion, packSchema: scene.packSchema, catalogCounts,
      chunks: scene.chunks, sampleCounts: counts, actors: scene.actors, scenery: scene.scenery, equipment: scene.equipment, errors, failedArt,
      fallbackSamples: fallback.length, fallbackFiles, fallbackExamples: fallback.slice(0, 16) };
    console.log(JSON.stringify(result, null, 2));
    if (scene.graphicsVersion !== 'originals' || !scene.chunks || !scene.worldArt.length || errors.length || failedArt.length)
      throw new Error('Compiled Originals scene could not be validated');
    if (validateOnly) return null;
    if (fallback.length) throw new Error('The rendered scene still sampled unauthored graphics. No screenshot was saved.');
    if (scene.clip.width < 960 || scene.clip.height < 600) throw new Error('The world viewport is below the capture size');
    return await page.screenshot({ clip: scene.clip, type: 'png', animations: 'disabled', caret: 'hide',
      style: '.uo-panel { visibility: hidden !important; }' });
  } finally {
    await browser.close();
  }
}

async function main() {
  const [flag, ...rest] = process.argv.slice(2);
  if (rest.length || (flag && flag !== '--validate-only')) throw new Error('Use --validate-only or run without options');
  const validateOnly = flag === '--validate-only';
  const index = await readFile(indexPath);
  const revision = digest(index);
  const coverage = validateOnly ? null : await requirePublishedCatalog();
  if (!validateOnly && digest(await readFile(indexPath)) !== revision) throw new Error('Originals catalog changed during the coverage audit');
  if (coverage) console.log(JSON.stringify({ coverage: coverage.status, published: coverage.totalPublished, remaining: coverage.remaining }));
  await readFile(resolve(dist, 'index.html'));
  const { server, origin } = await serveScene(index);
  try {
    const screenshot = await inspectScene(origin, validateOnly, JSON.parse(index).counts);
    if (screenshot && coverage) {
      if (digest(await readFile(indexPath)) !== revision) throw new Error('Originals catalog changed during capture');
      await mkdir(dirname(output), { recursive: true });
      const next = `${output}.${randomUUID()}.tmp`;
      try {
        await writeFile(next, screenshot, { flag: 'wx' });
        await rename(next, output);
      } catch (error) {
        await unlink(next).catch(() => {});
        throw error;
      }
      console.log(JSON.stringify({ screenshot: output, verifiedCatalogEntries: coverage.totalPublished }));
    }
  } finally {
    await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  }
}

await main().catch(error => { console.error(error.message); process.exitCode = 1; });
