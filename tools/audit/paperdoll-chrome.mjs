import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { out: { type: 'string' }, workspace: { type: 'string' },
  cache: { type: 'string' }, baseline: { type: 'string' }, 'overlay-source': { type: 'string' },
  'baseline-source': { type: 'string' }, 'capture-only': { type: 'boolean' }, 'check-themed': { type: 'boolean' },
  'check-character': { type: 'boolean' }, 'paperdoll-only': { type: 'boolean' } } });
const root = values.workspace ? resolve(values.workspace) : fileURLToPath(new URL('../..', import.meta.url));
const client = resolve(root, 'apps/client');
const publicRoot = resolve(client, 'public');
const require = createRequire(resolve(client, 'package.json'));
const { chromium } = require('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
assert.ok(!values['baseline-source'] || !values['overlay-source'], 'Choose a baseline archive or a candidate overlay');
assert.ok(values.out, 'Pass --out <directory>');
const output = resolve(values.out);
const viewport = { width: 1220, height: 760 };
const resolution = 2;
const leatherTexture = '/custom/ui/armory-leather.webp';

const overlayModules = new Map();
const overlayAssets = new Map();
const moduleKey = path => path.replaceAll('\\', '/');
let archivedIndex;
if (values['baseline-source']) {
  const archive = resolve(values['baseline-source']);
  for (const source of ['ui/gumps/paperdoll-gump.js', 'ui/gumps/window-gump.js', 'ui/gumps/journal-gump.js', 'ui/gumps/skills-gump.js', 'ui/gumps/container-gump.js',
    'ui/controls/button.js', 'ui/ui-manager.js']) {
    const archivedFile = resolve(archive, posix.basename(source));
    if (existsSync(archivedFile)) overlayModules.set(moduleKey(resolve(client, 'src', source)), await readFile(archivedFile, 'utf8'));
  }
  archivedIndex = await readFile(resolve(archive, 'index.json'));
}

if (values['overlay-source']) {
  async function addOverlay(directory, relative = '') {
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const file = resolve(directory, item.name);
      const entry = posix.join(relative, item.name);
      if (item.isDirectory()) await addOverlay(file, entry);
      else if (/\.[cm]?js$/.test(item.name)) overlayModules.set(moduleKey(resolve(client, entry)), await readFile(file, 'utf8'));
      else if (entry.startsWith('public/') && entry.endsWith('.webp')) overlayAssets.set(entry.slice('public'.length), file);
    }
  }
  await addOverlay(resolve(values['overlay-source']));
}

const cacheDir = values.cache ? resolve(values.cache) : resolve(root, '.tmp/paperdoll-vite/chrome-audit');
const readOnlyConfig = values.workspace ? {
  configFile: false,
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(await readFile(resolve(client, 'package.json'), 'utf8')).version) },
  resolve: { alias: { '@': resolve(client, 'src') } },
  publicDir: false,
  optimizeDeps: { entries: ['index.html'], include: ['pixi.js'], exclude: ['@uo/protocol'] },
} : {};
const server = await createServer({
  ...readOnlyConfig,
  root: client,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false, fs: { allow: [root, cacheDir] } },
  plugins: [{
    name: 'paperdoll-chrome-baseline',
    enforce: 'pre',
    resolveId(source, importer) {
      const key = source.startsWith('./') || source.startsWith('../')
        ? importer && moduleKey(resolve(posix.dirname(importer), source))
        : source.startsWith('/src/') ? moduleKey(resolve(client, source.slice(1))) : null;
      return overlayModules.has(key) ? key : null;
    },
    load(id) { return overlayModules.get(id); },
    configureServer(vite) {
      vite.middlewares.use((request, response, next) => {
        const path = new URL(request.url, 'http://127.0.0.1').pathname;
        if (overlayAssets.has(path)) {
          response.setHeader('content-type', 'image/webp');
          createReadStream(overlayAssets.get(path)).pipe(response);
        } else if (archivedIndex && path === '/custom/nodeuo-originals/index.json') {
          response.setHeader('content-type', 'application/json');
          response.end(archivedIndex);
        } else if (path.startsWith('/custom/nodeuo-originals/') && path.endsWith('.png')) {
          const file = resolve(publicRoot, `.${path}`);
          if (!existsSync(file)) return next();
          response.setHeader('content-type', 'image/png');
          createReadStream(file).pipe(response);
        } else next();
      });
      if (values.workspace) vite.middlewares.use(require('sirv')(publicRoot, { dev: true, etag: true }));
    },
  }],
});

async function open(browser, profile) {
  const page = await browser.newPage({ viewport, serviceWorkers: 'block' });
  const errors = [];
  const leatherResponses = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (new URL(response.url()).pathname === leatherTexture) leatherResponses.push(response.status());
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?runtimeAudit=1&graphicsVersion=${profile}`,
    { waitUntil: 'commit', timeout: 60_000 });
  await page.waitForFunction(() => Boolean(globalThis.__uo?.gc?.scene), undefined, { timeout: 60_000 });
  await page.evaluate(async ({ profile, resolution, checkThemed }) => {
    const [{ assets }, { PaperdollGump }, { UIManager }, { bus }, { dragDrop }] = await Promise.all([
      import('/src/assets/asset-manager.js'), import('/src/ui/gumps/paperdoll-gump.js'),
      import('/src/ui/ui-manager.js'), import('/src/core/event-bus.js'), import('/src/managers/drag-drop.js'),
    ]);
    await assets.init({ preloadAtlasPages: false });
    if (assets.graphicsVersion !== profile) throw new Error(`Expected ${profile}, received ${assets.graphicsVersion}`);
    await document.fonts.ready;
    const { gc, world, net } = globalThis.__uo;
    const signals = [];
    net.send = packet => signals.push(['net', Array.from(new Uint8Array(packet))]);
    for (const type of ['macro:gump', 'macro:warmode', 'item:use', 'chat:system', 'drag:lifted', 'drag:equipped', 'drag:dropped']) {
      bus.on(type, payload => signals.push([type, payload ?? null]));
    }
    gc.app.ticker.stop();
    const ui = new UIManager(gc.ui);
    ui.setScale(1);
    const player = Object.assign(world.ensureMobile(0xc81000), {
      body: 400, hue: 0x841c, name: 'Alden Marek', isPlayer: true, equipment: new Map(),
      hits: 81, hitsMax: 96, stam: 72, stamMax: 80, mana: 33, manaMax: 54,
      str: 96, dex: 80, int: 54, gold: 448, weight: 67, maxWeight: 196,
    });
    world.player = player;
    const npc = Object.assign(world.ensureMobile(0xc81001), {
      body: 401, hue: 0x841c, name: 'Innkeeper Elara Dawnwatch', notoriety: 2, equipment: new Map(),
    });
    const outfits = [[1, 3937], [3, 5899], [4, 5433], [5, 5399], [13, 5055], [21, 3701]];
    for (const actor of [player, npc]) {
      for (const [layer, itemId] of outfits) {
        const serial = 0x41000000 + (actor.serial - player.serial) * 32 + layer;
        world.equipOnMobile(actor, layer, { serial, itemId, hue: 0 });
      }
    }
    const samples = new Map([
      ['paperdoll-player', ui.addGump(new PaperdollGump(player.serial, { x: 65, y: 80, renderer: gc.app.renderer }))],
      ['paperdoll-npc', ui.addGump(new PaperdollGump(npc.serial, { x: 545, y: 80, renderer: gc.app.renderer }))],
    ]);
    async function addCompanions() {
      const [{ StatusGump }, { ContainerGump }, { JournalGump }, { SkillsGump }] = await Promise.all([
        import('/src/ui/gumps/status-gump.js'), import('/src/ui/gumps/container-gump.js'),
        import('/src/ui/gumps/journal-gump.js'), import('/src/ui/gumps/skills-gump.js'),
      ]);
      const journal = new JournalGump();
      bus.emit('message:journal', { name: 'System', text: 'You enter the city gates.', ts: 1750000000000 });
      bus.emit('message:journal', { name: 'Elara', text: 'Welcome, traveller.', ts: 1750000001000 });
      const skills = new SkillsGump();
      bus.emit('skills:list', { skills: [
        { id: 1, value: 613, base: 613, cap: 1000, lock: 0 },
        { id: 7, value: 552, base: 552, cap: 1000, lock: 0 },
      ] });
      samples.set('status', ui.addGump(new StatusGump()));
      samples.set('backpack', ui.addGump(new ContainerGump(player.equipment.get(21).serial)));
      samples.set('journal', ui.addGump(journal));
      samples.set('skills', ui.addGump(skills));
      bus.emit('container:contents', { containerSerial: player.equipment.get(21).serial, items: [
        { serial: 0x41000121, itemId: 0x0f7a, amount: 8, gridX: 22, gridY: 28 },
        { serial: 0x41000122, itemId: 0x0f82, amount: 5, gridX: 84, gridY: 39 },
        { serial: 0x41000123, itemId: 0x099b, amount: 2, gridX: 49, gridY: 72 },
        { serial: 0x41000124, itemId: 0x0eed, amount: 80, gridX: 107, gridY: 86 },
      ] });
    }
    const rect = control => [control.x, control.y, control.width, control.height];
    const loaded = control => control && (!control._shimmer || control._sprite || control._tex);
    function loading(key) {
      const gump = samples.get(key);
      return { chrome: Boolean(loaded(gump._frame ?? gump._bg)), body: Boolean(gump._body?._tex),
        fit: gump._originalPaperdollFit?.registration, slots: [...(gump._slots ?? [])].map(([layer, part]) => [layer, part.gumpId, Boolean(part._tex)]),
        buttons: (gump._sideButtons ?? []).map(part => [part.normalGumpId, Boolean(loaded(part))]) };
    }
    function ready(key) {
      const gump = samples.get(key);
      if (!gump) return false;
      if (!key.startsWith('paperdoll-')) return loaded(gump._bg) && !gump._bg._building
        && (key !== 'backpack' || (gump._byItem.size === 4 && [...gump._byItem.values()].every(row => loaded(row.tile))));
      const gear = gump._gear;
      return loaded(gump._frame) && gump._body._tex && [...gump._slots.values()].every(row => row._tex)
        && (!gear?.sockets || [...gear.sockets.values(), gear.bag].every(row => !row.equipment || row.icon?._sprite))
        && gump._sideButtons.every(loaded)
        && (!checkThemed || profile !== 'originals' || !gump._chrome || gump._frame.galleryReady
          || gump._frame.node.children.some(child => child.texture && child.mask))
        && (profile !== 'originals' || gump._originalPaperdollFit?.registration === 'front');
    }
    function details(key) {
      const gump = samples.get(key);
      return { bounds: rect(gump), title: gump._title?.node?.getLocalBounds(),
        registration: gump._originalPaperdollFit?.registration ?? null, issues: gump._qualityAudit?.issues ?? [],
        ...(key === 'backpack' ? { weight: gump._weightLbl?._cachedText, plaque: Boolean(gump._weightBacking),
          cargo: [...gump._byItem.values()].map(item => ({ id: item.item?.itemId, bounds: rect(item) })) } : {}),
        frame: gump._frame?._tex?._uoGfxV2File ?? gump._frame?.gumpId ?? gump._bg?.gumpId ?? gump._bg?.baseGumpId ?? null,
        buttons: (gump._sideButtons ?? []).map(button => ({ bounds: rect(button), enabled: button.enabled,
          id: button.normalGumpId, label: button._captionText, hit: pointFor(key, button) })),
        body: gump._body && rect(gump._body),
        slots: gump._slots && [...gump._slots].map(([layer, control]) => ({ layer, bounds: rect(control), hit: pointFor(key, control) })) };
    }
    function pointFor(key, control, predicate = () => true) {
      const gump = samples.get(key);
      const [x, y, width, height] = rect(control);
      const point = [x + Math.floor(width / 2), y + Math.floor(height / 2)];
      if (ui.pickAtScreen(gump.x + point[0], gump.y + point[1])?.control === control && predicate(...point)) return point;
      for (let dy = 1; dy < height - 1; dy += 2) {
        for (let dx = 1; dx < width - 1; dx += 2) {
          if (!predicate(x + dx, y + dy)) continue;
          if (ui.pickAtScreen(gump.x + x + dx, gump.y + y + dy)?.control === control) return [x + dx, y + dy];
        }
      }
      return null;
    }
    function image(key, frame, figureOnly = false) {
      const gump = samples.get(key);
      const [x, y, width, height] = frame ?? [0, 0, gump.width, gump.height];
      const region = { copyTo(target) { return target.set(x, y, width, height); } };
      const hide = figureOnly ? gump.node.children.filter(child => child.visible && child !== gump._body.node
        && ![...gump._slots].some(([layer, part]) => layer !== 21 && part.node === child)) : [];
      try {
        for (const child of hide) child.visible = false;
        return gc.app.renderer.extract.canvas({ target: gump.node, frame: region, resolution }).toDataURL();
      } finally {
        for (const child of hide) child.visible = true;
      }
    }
    globalThis.chromeAudit = { addCompanions, ready, loading, details, image, samples, ui, player, npc, bus, dragDrop, signals, pointFor };
  }, { profile, resolution, checkThemed: Boolean(values['check-themed']) });
  return { page, errors, leatherResponses };
}

async function capture(page, profile, name, { frame, suffix = '', figureOnly = false } = {}) {
  await page.waitForFunction(name => globalThis.chromeAudit.ready(name), name, { timeout: 45_000 }).catch(async cause => {
    const loading = await page.evaluate(name => globalThis.chromeAudit.loading(name), name);
    throw new Error(`${profile}/${name} failed to mount: ${JSON.stringify(loading)}`, { cause });
  });
  const capture = await page.evaluate(({ name, frame, figureOnly }) => {
    const audit = globalThis.chromeAudit;
    const details = audit.details(name);
    return { details, image: audit.image(name, frame, figureOnly) };
  }, { name, frame, figureOnly });
  const bytes = Buffer.from(capture.image.split(',')[1], 'base64');
  const size = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  assert.deepEqual(size, (frame?.slice(2) ?? capture.details.bounds.slice(2)).map(n => n * resolution));
  const file = `${profile}-${name}${suffix}.png`;
  await writeFile(resolve(output, file), bytes);
  return { ...capture.details, file, size, sha256: createHash('sha256').update(bytes).digest('hex') };
}

async function run(browser, profile) {
  const { page, errors, leatherResponses } = await open(browser, profile);
  try {
    const result = {};
    for (const key of ['paperdoll-player', 'paperdoll-npc']) {
      result[key] = await capture(page, profile, key);
      result[key].figureSha256 = (await capture(page, profile, key, {
        frame: [...result[key].body.slice(0, 2), 260, 237], suffix: '-figure', figureOnly: true,
      })).sha256;
    }
    if (!values['paperdoll-only']) {
      await page.evaluate(() => globalThis.chromeAudit.addCompanions());
      for (const key of ['status', 'backpack', 'journal', 'skills']) result[key] = await capture(page, profile, key);
      await page.evaluate(() => {
        const { samples, ui } = globalThis.chromeAudit;
        for (const key of ['status', 'backpack', 'journal', 'skills']) ui.removeGump(samples.get(key));
      });
    }
    if (values['check-themed']) {
      if (result.backpack) {
        assert.equal(result.backpack.plaque, profile === 'originals');
        assert.ok(/^weight: [1-9]\d*$/.test(result.backpack.weight), 'Backpack fixture should carry weight');
      }
      if (profile === 'originals') {
        assert.ok(leatherResponses.some(status => status >= 200 && status < 300), 'Leather texture was not served');
        result.resources = { leatherTexture: leatherResponses };
      } else assert.deepEqual(leatherResponses, [], 'Classic requested Originals leather');
    }
    if (values['check-themed'] && profile === 'originals') result.skinStates = await checkSkinStates(page, profile);
    if (!values['capture-only']) result.interactions = await checkInteractions(page, profile);
    if (values['check-character']) {
      const { checkCharacter } = await import('./character-ui.mjs');
      result.character = await checkCharacter(page, profile, capture, { paperdollOnly: values['paperdoll-only'] });
    }
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await page.close();
  }
}

async function checkSkinStates(page, profile) {
  const key = 'paperdoll-player';
  const lead = await page.evaluate(key => globalThis.chromeAudit.details(key), key);
  const button = lead.buttons.find(row => row.label === 'Help');
  const frame = button.bounds;
  const idle = await capture(page, profile, key, { frame, suffix: '-button-idle' });
  await page.mouse.move(...button.hit.map((n, axis) => n + lead.bounds[axis]));
  await page.waitForFunction(key => globalThis.chromeAudit.samples.get(key)._sideButtons[0]._hovered, key);
  const hover = await capture(page, profile, key, { frame, suffix: '-button-hover' });
  assert.notEqual(hover.sha256, idle.sha256, 'Pointer hover did not change Originals button pixels');
  await page.mouse.move(0, 0);
  const warMode = value => page.evaluate(value => {
    const audit = globalThis.chromeAudit;
    audit.player.warMode = value;
    audit.bus.emit('player:warmode', { warMode: value });
    const war = audit.samples.get('paperdoll-player')._warButton;
    return { selected: war.selected, label: war._captionText, bounds: [war.x, war.y, war.width, war.height] };
  }, value);
  const peace = await warMode(false);
  assert.deepEqual([peace.selected, peace.label], [false, 'Peace']);
  const peaceImage = await capture(page, profile, key, { frame: peace.bounds, suffix: '-peace' });
  const war = await warMode(true);
  assert.deepEqual([war.selected, war.label, war.bounds], [true, 'War', peace.bounds]);
  const warImage = await capture(page, profile, key, { frame: war.bounds, suffix: '-war' });
  assert.notEqual(warImage.sha256, peaceImage.sha256, 'Active war mode did not change Originals pixels');
  await warMode(false);
  const title = await page.evaluate(key => {
    const audit = globalThis.chromeAudit;
    const gump = audit.samples.get(key);
    const name = audit.player.name;
    audit.player.name = 'WWWWWWWWWW Margrave Dawnwatch';
    audit.bus.emit('mobile:update', audit.player);
    const result = {
      interactive: gump._title.acceptMouseInput,
      scale: gump._title.node.scale.x,
      backpackHit: Boolean(audit.pointFor(key, gump._gear?.bag ?? gump._slots.get(21))),
    };
    audit.player.name = name;
    audit.bus.emit('mobile:update', audit.player);
    return result;
  }, key);
  assert.ok(title.scale < 1, 'Long character name was not reduced to its plaque');
  assert.ok(!title.interactive && title.backpackHit, 'Long character name interfered with backpack picking');
  return { idle: idle.file, hover: hover.file, peace: peaceImage.file, war: warImage.file, title };
}

async function checkInteractions(page, profile) {
  const playerKey = 'paperdoll-player';
  const npcKey = 'paperdoll-npc';
  const state = key => page.evaluate(key => globalThis.chromeAudit.details(key), key);
  const signals = () => page.evaluate(() => globalThis.chromeAudit.signals.splice(0));
  const locate = (key, part) => page.evaluate(({ key, part }) => {
    const audit = globalThis.chromeAudit;
    const gump = audit.samples.get(key);
    const control = part === 'frame' ? gump._frame : part === 'body' ? gump._body
      : part === 'title' ? gump._title : part === 21 && gump._gear ? gump._gear.bag : gump._slots.get(part);
    const point = control && audit.pointFor(key, control);
    return point && [gump.x + point[0], gump.y + point[1]];
  }, { key, part });
  const sendHeld = () => page.evaluate(() => globalThis.chromeAudit.dragDrop.tryLift({
    serial: 0x41000110, itemId: 5399, amount: 1,
  }));
  const click = async point => {
    assert.ok(point, 'Expected a hittable control');
    await page.mouse.click(...point);
  };
  const drag = async (start, end) => {
    assert.ok(start && end, 'Expected source and target hitboxes');
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end, { steps: 10 });
    await page.mouse.up();
  };
  const expectEquip = async (layer, mobile) => {
    const events = await signals();
    assert.ok(events.some(([type, value]) => type === 'net' && value[0] === 0x13 && value[5] === layer),
      `No equip packet for layer ${layer}: ${JSON.stringify(events)}`);
    assert.ok(events.some(([type, value]) => type === 'drag:equipped' && value.layer === layer && value.mobile === mobile));
    return events;
  };
  const named = new Map([
    [0x07ef, 'help'], [0x07d6, 'options'], [0x07d9, 'logout'], [0x07dc, 'journal'], [0x07df, 'skills'],
    [0x07e2, 'profile'], [0x07eb, 'status'], [0x07e5, 'warmode'],
  ]);
  const initial = await state(playerKey);
  const npc = await state(npcKey);
  assert.equal(initial.buttons.length, named.size);
  assert.equal(npc.buttons.length, 0);
  assert.deepEqual(initial.body.slice(0, 2), [114, 59]);
  assert.deepEqual(npc.body.slice(0, 2), [8, 19]);
  assert.ok(initial.buttons.every(button => button.hit && button.enabled));
  if (values['check-themed']) {
    assert.deepEqual(initial.bounds.slice(2), [412, 476]);
    assert.deepEqual(npc.bounds.slice(2), profile === 'originals' ? [262, 314] : [262, 324]);
  }
  const actions = [];
  for (const [i, button] of initial.buttons.entries()) {
    const action = named.get(button.id) ?? button.label.toLowerCase();
    const point = button.hit.map((n, axis) => n + initial.bounds[axis]);
    await signals();
    await click(point);
    const activated = await signals();
    if (action === 'profile') assert.ok(activated.some(([type, value]) => type === 'net' && value[0] === 0xb8));
    else if (['warmode', 'peace', 'war'].includes(action)) assert.ok(activated.some(([type]) => type === 'macro:warmode'));
    else assert.ok(activated.some(([type, value]) => type === 'macro:gump' && value.kind === action), `Missing ${action}`);
    actions.push(action);
    if (i !== 0) continue;
    await page.evaluate(() => { globalThis.chromeAudit.samples.get('paperdoll-player')._sideButtons[0].enabled = false; });
    await click(point);
    assert.deepEqual(await signals(), [], 'A disabled Paperdoll action responded to a click');
    await page.evaluate(() => { globalThis.chromeAudit.samples.get('paperdoll-player')._sideButtons[0].enabled = true; });
  }
  const playerSerial = await page.evaluate(() => globalThis.chromeAudit.player.serial);
  await drag(await locate(playerKey, 'frame'), [initial.bounds[0] + 85, initial.bounds[1] + 130]);
  assert.notDeepEqual((await state(playerKey)).bounds.slice(0, 2), initial.bounds.slice(0, 2), 'Frame failed to drag');
  for (const part of ['body', 'frame']) {
    assert.ok(await sendHeld());
    await click(await locate(playerKey, part));
    await expectEquip(5, playerSerial);
  }
  await drag(await locate(playerKey, 1), await locate(playerKey, 'frame'));
  const physical = await expectEquip(1, playerSerial);
  assert.ok(physical.some(([type, value]) => type === 'net' && value[0] === 0x07 && value[5] === 0 && value[6] === 1));
  assert.ok(await sendHeld());
  await click(await locate(playerKey, 21));
  const dropped = await signals();
  const packSerial = await page.evaluate(() => globalThis.chromeAudit.player.equipment.get(21).serial);
  assert.ok(dropped.some(([type, value]) => type === 'drag:dropped' && value.container === packSerial));
  assert.ok(dropped.some(([type, value]) => type === 'net' && value[0] === 0x08));
  assert.ok(await sendHeld());
  await click(await locate(npcKey, 'frame'));
  const rejected = await signals();
  assert.ok(rejected.some(([type, value]) => type === 'chat:system' && value.text.includes('equip')));
  assert.ok(!rejected.some(([type, value]) => type === 'net' && value[0] === 0x13));
  await page.evaluate(() => globalThis.chromeAudit.dragDrop.reject());
  await page.mouse.click(...await locate(npcKey, 'frame'), { button: 'right' });
  assert.ok(await page.evaluate(() => !globalThis.chromeAudit.ui.gumps.includes(globalThis.chromeAudit.samples.get('paperdoll-npc'))));
  await page.mouse.click(...await locate(playerKey, 'frame'), { button: 'right' });
  assert.ok(await page.evaluate(() => !globalThis.chromeAudit.ui.gumps.includes(globalThis.chromeAudit.samples.get('paperdoll-player'))));
  return { actions, disabled: true, dragHandle: true, frameDrop: true, bodyDrop: true, nativeHeldDrag: true,
    backpackDrop: true, npcDropRejected: true, rightClickClose: true };
}

let browser;
try {
  await mkdir(output, { recursive: true });
  await server.listen();
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  const reports = [];
  for (const profile of ['originals', 'classic']) reports.push([profile, await run(browser, profile)]);
  const report = { viewport, resolution, profiles: Object.fromEntries(reports) };
  if (values.baseline) {
    const baseline = JSON.parse(await readFile(resolve(values.baseline, 'report.json'), 'utf8'));
    assert.deepEqual([viewport, resolution], [baseline.viewport, baseline.resolution]);
    for (const profile of ['classic', 'originals']) {
      const current = report.profiles[profile], previous = baseline.profiles[profile];
      for (const key of ['paperdoll-player', 'paperdoll-npc']) {
        if (previous[key].figureSha256) assert.equal(current[key].figureSha256,
          previous[key].figureSha256, `${profile} ${key} figure changed`);
      }
      if (values['paperdoll-only']) {
        assert.equal(current['paperdoll-npc'].sha256, previous['paperdoll-npc'].sha256, 'NPC chrome changed');
        assert.notEqual(current['paperdoll-player'].sha256, previous['paperdoll-player'].sha256, 'Player was not restyled');
      }
    }
    if (!values['paperdoll-only']) {
      for (const [key, capture] of Object.entries(report.profiles.classic)) {
        if (capture.sha256 && key !== 'paperdoll-player') {
          assert.equal(capture.sha256, baseline.profiles.classic[key].sha256, `Classic ${key} changed`);
        }
      }
    }
    if (values['check-themed'] && !values['paperdoll-only']) {
      for (const key of ['paperdoll-player', 'paperdoll-npc', 'backpack', 'journal', 'skills']) {
        assert.notEqual(report.profiles.originals[key].sha256, baseline.profiles.originals[key].sha256,
          `Originals ${key} was not restyled`);
      }
      assert.deepEqual(report.profiles.originals.backpack.cargo, baseline.profiles.originals.backpack.cargo,
        'Backpack item positions changed');
    }
  }
  await writeFile(resolve(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ output, profiles: reports.map(([profile]) => profile) }));
} finally {
  await browser?.close();
  await server.close();
}
