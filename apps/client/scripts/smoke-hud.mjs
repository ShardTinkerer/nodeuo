// Standalone browser exercise of the Pixi HUD and UIManager dispatch.
// No login, bridge, persistent browser profile or world save is involved.
/* global hud */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import sirv from 'sirv';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, process.argv[2] || '../../artifacts/hud-smoke');
const real = existsSync(resolve(root, 'public/assets/map0.bin')) && !process.env.HUD_NO_ASSETS;
const fixture = `
import { Application, Container, Graphics, Rectangle, Text } from 'pixi.js';
import { GameScene } from '/src/scenes/game-scene.js';
import { assets } from '/src/assets/asset-manager.js';
import { bus } from '/src/core/event-bus.js';
import { profile } from '/src/managers/profile-manager.js';
import { net } from '/src/net/net-client.js';
import { camera } from '/src/renderer/camera.js';
import { world } from '/src/world/world.js';
import { UIManager } from '/src/ui/ui-manager.js';
import { uiManagerInstance } from '/src/ui/ui-manager-singleton.js';
import { TopBarGump } from '/src/ui/gumps/top-bar-gump.js';
import { MinimapGump } from '/src/ui/gumps/minimap-gump.js';
import { WorldmapGump } from '/src/ui/gumps/worldmap-gump.js';
import { ActionBarGump } from '/src/ui/gumps/action-bar-gump.js';
import { importActionBarProfile, readActionBarPage } from '/src/ui/gumps/spell-shortcut-drag.js';

const app = new Application();
await app.init({width:innerWidth,height:innerHeight,background:0x0b1215,antialias:false,roundPixels:true,resolution:1,autoStart:false});
document.body.append(app.canvas);
const game = new GameScene({app});
game._Pixi = {Container, Graphics, Rectangle, Text};
game._backdrop = app.stage.addChild(new Graphics());
const scene = app.stage.addChild(new Container());
scene.mask = game._mask = app.stage.addChild(new Graphics());
game._frame = app.stage.addChild(new Graphics());
game._zoomInBtn = app.stage.addChild(game._makeZoomButton('+', () => camera.zoomIn()));
game._zoomOutBtn = app.stage.addChild(game._makeZoomButton('-', () => camera.zoomOut()));
const ui = new UIManager(app.stage.addChild(new Container()));
game._ui = ui;
uiManagerInstance.set(ui);
const sent = [];
net.send = packet => sent.push([...packet]);
game.resize(innerWidth, innerHeight);
world.player = Object.assign(world.ensureMobile(1234), { x: 1494, y: 1624, map: 0 });
if (${real}) {
  await assets.init({ facet: 0 });
  if (${!!process.env.HUD_TERRAIN}) {
    const { TileRenderer } = await import('/src/renderer/tile-renderer.js');
    const layer = scene.addChild(new Container());
    layer.sortableChildren = true;
    const tiles = new TileRenderer(layer);
    const {viewW, viewH, zoom} = camera;
    const {x,y} = world.player;
    await assets.fetchBlock(x >> 3, y >> 3, 0);
    const centerZ = assets.landAt(x,y,0).z;
    world.player.z = centerZ;
    camera.follow(x,y,centerZ);
    camera.apply(scene);
    for (let frame=0; frame<600; frame++) {
      bus.emit('frame:tick', performance.now());
      tiles.update(x, y, camera.visibleTileRadius(), performance.now(), {viewW,viewH,zoom,centerZ});
      if (frame > 4 && tiles.diagnosticsSnapshot().readyChunks === tiles.visuals.size) break;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    if (tiles.diagnosticsSnapshot().readyChunks !== tiles.visuals.size) throw new Error('Unresolved map tiles');
  }
} else {
  assets.ensureFacetLoaded = async () => true;
  assets.landAt = (x,y) => ({ id: (x+y)%48 > 24 ? 0x03 : 0xa8 });
  assets.isMapRegionLoaded = () => true;
  assets.gumpTexture = async () => null;
}
profile.set('worldmap.zoom', 2);
profile.set('worldmap.markers', [{x: 1554, y: 1590, facet: 0, label: 'Inn', color: 0xffc460}]);
const top = ui.addGump(new TopBarGump());
const bar = ui.addGump(new ActionBarGump());
const mini = ui.addGump(new MinimapGump());
mini.tick(.25);
const kinds = [];
bus.on('macro:gump', ({ kind }) => kinds.push(kind));
const showMap = () => {
  const map = ui.addGump(new WorldmapGump());
  globalThis.hud.map = map;
};
const fill = () => importActionBarProfile({version:2, activePage:0,
  pages:[[4,18,29,44, {type:'skill',id:22,name:'Hiding'}, 7, 33, 38]]});
const resize = () => {
  app.renderer.resize(innerWidth, innerHeight);
  bus.emit('ui:viewport-resized', {width:innerWidth,height:innerHeight});
  game.resize(innerWidth, innerHeight);
  camera.apply(scene);
};
const reopen = () => {
  globalThis.hud.top.close();
  globalThis.hud.top = ui.addGump(new TopBarGump());
};
globalThis.hud = {app, game, camera, resize, reopen, ui, top, bar, mini, assets, bus, sent, kinds, profile, showMap, fill, readActionBarPage};
`;

const serve = sirv(resolve(root, 'public'), { dev: true });
const server = await createServer({
  root, configFile: false, publicDir: false, logLevel: 'error',
  server: { host: '127.0.0.1', port: Number(process.env.HUD_PORT || 5489), strictPort: true, watch: null, hmr: false },
  cacheDir: resolve(root, 'node_modules/.vite-hud'),
  optimizeDeps: { include: ['pixi.js', 'pixi.js/ktx2'], noDiscovery: true },
  plugins: [{
    name: 'hud-only',
    configureServer(vite) {
      vite.middlewares.use((request, response, next) => {
        if (request.url === '/hud') {
          response.setHeader('content-type', 'text/html');
          response.end('<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}canvas{display:block}</style><script type="module" src="/hud-fixture.js"></script>');
        } else if (request.url.startsWith('/assets/') || request.url.startsWith('/custom/')) {
          serve(request, response, () => { response.writeHead(404); response.end(); });
        } else next();
      });
    },
    resolveId(id) { if (id === '/hud-fixture.js') return id; },
    load(id) { if (id === '/hud-fixture.js') return fixture; },
  }],
});

let browser;
try {
  await mkdir(out, { recursive: true });
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
  await page.goto(server.resolvedUrls.local[0] + 'hud');
  await page.waitForFunction(() => !!globalThis.hud, null, { timeout: 30000 });
  const positions = await page.evaluate(() => {
    const { game, ui } = hud;
    const place = (x, y, canMove) => {
      const window = { x, y, canMove, width: 300, height: 200,
        setPosition(left, top) { this.x = left; this.y = top; } };
      game._placeServerGump(window);
      return [window.x, window.y];
    };
    const x = Math.floor(innerWidth / ui.scale) - 100;
    return { x, clear:place(12, 16, true), fixed:place(x, 16, false), fitted:place(x, 16, true) };
  });
  assert.deepEqual(positions.clear, [12, 16], 'preserve an unobstructed server origin');
  assert.deepEqual(positions.fixed, [positions.x, 16], 'honour nomove even near a viewport edge');
  assert.deepEqual(positions.fitted, [positions.x - 200, 16], 'keep the right edge on screen');
  const shot = async name => {
    await page.evaluate(() => hud.app.render());
    await page.screenshot({path: resolve(out, name + '.png')});
  };
  const at = (key, prop, index, dx = 0, dy = 0) => page.evaluate(([key, prop, index, dx, dy]) => {
    const g = hud[key], c = index == null ? g[prop] : g[prop][index];
    const scale = g.contentScale || 1;
    return [(g.x + (c.x + c.width/2 + dx)*scale)*hud.ui.scale, (g.y + (c.y + c.height/2 + dy)*scale)*hud.ui.scale];
  }, [key, prop, index, dx, dy]);
  const click = async (key, prop, index, button = 'left') =>
    page.mouse.click(...await at(key, prop, index), {button});
  const checkInsets = async () => {
    const gaps = await page.evaluate(() => {
      const {top, game, camera, ui} = hud;
      return [
        top.x * ui.scale - camera.viewX,
        top.y * ui.scale - camera.viewY,
        game._zoomOutBtn.x - (top.x + top.width * top.contentScale) * ui.scale,
        game._zoomInBtn.y - camera.viewY,
        camera.viewX + camera.viewW - game._zoomInBtn.x - 26,
      ];
    });
    assert.ok(gaps.every((gap, i) => Math.abs(gap - 8) <= (i === 2 ? 2 : 1)), 'frame insets ' + gaps);
  };

  await page.waitForFunction(() => !hud.mini._warming);
  assert.ok(await page.evaluate(() => {
    hud.mini.tick(.25);
    return new Set(hud.mini._basePixels).size > 1;
  }), 'minimap must load its own terrain');
  await shot('hud-default');
  await checkInsets();
  assert.ok(await page.evaluate(() => hud.top._btns.every(button => button.y === hud.top._btns[0].y)));
  await click('top', '_collapse');
  assert.equal(await page.evaluate(() => hud.top._btns.every(b => !b.node.visible)), true);
  await click('top', '_collapse');
  await click('top', '_btns', 11, 'right');
  await click('top', '_btns', 7);
  assert.deepEqual(await page.evaluate(() => hud.kinds), ['worldmap']);
  await click('bar', '_previousPage');
  assert.equal(await page.evaluate(() => hud.readActionBarPage()), 4);
  await click('bar', '_nextPage');
  assert.equal(await page.evaluate(() => hud.readActionBarPage()), 0);
  await page.evaluate(() => hud.fill());
  await click('bar', '_slots', 0);
  await click('bar', '_slots', 4);
  assert.deepEqual(await page.evaluate(() => hud.sent.map(p => p[0])), [0x12, 0x12]);
  await page.evaluate(() => {
    const {bar} = hud;
    bar._cooldown({id:'spell:4',durationMs:60000});
    bar.tick(0, performance.now()+30000);
    bar.activate(0);
  });
  assert.equal(await page.evaluate(() => hud.sent.length), 2);
  if (real) await page.waitForFunction(() => hud.bar._slots.every(s => !s.spell || s._pic._sprite));
  await page.mouse.move(2, 2);
  await shot('hud-actions');
  await page.evaluate(() => hud.showMap());
  await page.waitForFunction(() => hud.map._facetReady && hud.map._staticRadarKey && !hud.map._terrainPendingKey);
  const surface = await at('map', '_surface');
  await page.mouse.move(...surface);
  await page.mouse.down();
  await page.mouse.move(surface[0]+50, surface[1]-25);
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => [hud.map._cx, hud.map._cy, hud.map._autoPan]), [1474, 1634, false]);
  await page.mouse.wheel(0,-120);
  await page.waitForFunction(() => hud.map._zoom === 3);
  await click('map','_zoomOut');
  await click('map','_centerBtn');
  assert.deepEqual(await page.evaluate(() => [hud.map._cx,hud.map._cy,hud.map._autoPan]), [1494,1624,true]);
  await click('map','_plotBtn');
  for (const [dx,dy] of [[-174,78],[-117,78],[-74,32],[-28,32],[0,0]]) {
    await page.mouse.click(...await at('map','_surface',null,dx,dy));
  }
  await click('map','_plotBtn');
  assert.equal(await page.evaluate(() => hud.profile.get('worldmap.routes.0').length), 5);
  await page.waitForFunction(() => !hud.map._staticRadarPendingKey && !hud.map._terrainPendingKey);
  await page.evaluate(() => hud.mini.tick(2));
  await page.mouse.move(...await at('map', '_surface', null, 120, -68));
  assert.equal(await page.evaluate(() => hud.map._hoveredPin?.label), 'Inn');
  await shot('hud-atlas');
  await click('map','_clearRouteBtn');
  assert.equal(await page.evaluate(() => hud.map._route.length), 0);
  page.once('dialog', async dialog => { await dialog.dismiss(); });
  await click('map', '_surface', null, 'right');
  assert.equal(await page.evaluate(() => hud.ui.gumps.includes(hud.map)), true);
  await click('map','_facetButtons',1);
  assert.equal(await page.evaluate(() => hud.map._mapFacet), 1);
  await click('map','_centerBtn');
  await page.waitForFunction(() => hud.map._facetReady && hud.map._mapFacet === 0);
  await page.mouse.move(...surface);
  await page.mouse.down();
  assert.equal(await page.evaluate(() => !!hud.map._panMove), true);
  await page.evaluate(() => hud.map.close());
  await page.mouse.up();
  assert.equal(await page.evaluate(() => !!hud.map._panMove), false);
  const from = await at('bar', '_slots', 4);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...await at('bar', '_slots', 9), { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => hud.bar._slots[9].action?.id), 22);
  await click('bar', '_slots', 9, 'right');
  assert.equal(await page.evaluate(() => hud.bar._slots[9].action), null);
  await page.mouse.click(...await page.evaluate(() => {
    const {mini, ui} = hud;
    return [(mini.x + 30)*ui.scale, (mini.y + 35)*ui.scale];
  }), {button:'right'});
  assert.equal(await page.evaluate(() => hud.ui.gumps.includes(hud.mini)), false);
  await page.setViewportSize({width:640,height:720});
  const fits = await page.evaluate(() => {
    const {ui,top,bar} = hud;
    hud.resize();
    hud.showMap();
    return [top,bar,hud.map].every(g =>
      (g.x + g.width*(g.contentScale || 1))*ui.scale <= innerWidth &&
      (g.y + g.height*(g.contentScale || 1))*ui.scale <= innerHeight - 60);
  });
  assert.ok(fits, 'HUD must fit a narrow viewport above the chat strip');
  await checkInsets();
  assert.ok(await page.evaluate(() => hud.top._btns.some(button => button.y > hud.top._btns[0].y)));
  await page.waitForFunction(() => hud.map._facetReady && hud.map._staticRadarKey && !hud.map._terrainPendingKey);
  await shot('hud-compact');
  await click('map','_zoomIn');
  assert.equal(await page.evaluate(() => hud.map._zoom), 3);
  await page.waitForFunction(() => !hud.map._staticRadarPendingKey && !hud.map._terrainPendingKey);
  const empty = await page.evaluate(() => {
    const {map} = hud;
    // Ocean is a completed region too. Re-rendering it must not start
    // a second statics fetch every time the previous promise resolves.
    map._staticRadar.clear();
    let refetches = 0;
    map._prepareStaticRadar = () => { refetches++; };
    map._render(true);
    return refetches;
  });
  assert.equal(empty, 0);
  await page.evaluate(() => hud.map.close());
  await shot('hud-compact-toolbar');
  await page.setViewportSize({width:1366,height:1000});
  await page.evaluate(() => {
    hud.resize();
    hud.profile.set('ui.scale', 1);
    hud.profile.saveGumpState('topbar', {x:hud.camera.viewX+4, y:hud.camera.viewY-6});
    hud.reopen();
  });
  await checkInsets();
  assert.ok(await page.evaluate(() => hud.top._btns.every(b =>
    b._lbl._text.resolution === 2 && b._lbl.node.scale.x === 1)), 'toolbar labels must retain their native size at 100%');
  await shot('hud-restored');
  await page.evaluate(() => hud.profile.set('ui.scale', 1.5));
  await checkInsets();
  await page.evaluate(() => hud.profile.set('ui.scale', 1));
  const dragStart = await page.evaluate(() => [hud.top.x + 120, hud.top.y + 3]);
  await page.mouse.move(...dragStart);
  await page.mouse.down();
  await page.mouse.move(dragStart[0] + 35, dragStart[1] + 70, {steps:4});
  await page.mouse.up();
  const manual = await page.evaluate(() => [hud.top.x,hud.top.y]);
  assert.ok(manual[1] > dragStart[1] + 30, 'toolbar can still be manually positioned ' + manual);
  await page.setViewportSize({width:1300,height:940});
  await page.evaluate(() => { hud.resize(); hud.reopen(); });
  assert.deepEqual(await page.evaluate(() => [hud.top.x,hud.top.y]), manual, 'manual position survives resize and reopen');
  await page.evaluate(() => {
    hud.top.setPosition(0, 0);
    hud.top.persistPosition();
    hud.reopen();
  });
  assert.deepEqual(await page.evaluate(() => [hud.top.x,hud.top.y]), [0,0], 'manual placement near a legacy corner');
  await page.evaluate(() => hud.ui.destroy());
  assert.deepEqual(errors, []);
  console.log('[smoke:hud] ok: Pixi, controls, map, routes, drag, hotbar, cleanup, resizing. Assets:', real, out);
} finally {
  await browser?.close();
  await server.close();
}
