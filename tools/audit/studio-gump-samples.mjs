// Regenerate the Studio starter layouts with real controls in a clean browser.
// node tools/audit/studio-gump-samples.mjs [--out path/to/samples.json]
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../..', import.meta.url));
const client = resolve(root, 'apps/client');
const require = createRequire(resolve(client, 'package.json'));
const { chromium } = require('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const { values } = parseArgs({ options: { out: { type: 'string' } } });
const target = values.out ? resolve(values.out) : resolve(root, 'apps/server/src/admin/studio-gump-samples.json');
const catalogue = JSON.parse(await readFile(resolve(client, 'public/client-gumps.json'), 'utf8'));
// Ignore authored overrides: the workbench layers them on the base geometry.
// Never use saved profile data, server responses or player-authored captions.
const definitions = catalogue.filter(row => !row.abstract).map(({ definitionId, className, type, scope, source }) =>
  ({ definitionId, className, type, scope, source }));
const essentials = ['PaperdollGump', 'StatusGump', 'JournalGump', 'TopBarGump', 'WorldmapGump', 'MinimapGump',
  'OptionsGump', 'SkillsGump', 'SkillGumpAdvanced', 'ContainerGump', 'ActionBarGump'];
const vite = await createServer({
  root: client, logLevel: 'error', cacheDir: resolve(root, '.tmp/studio-gump-samples'),
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
});
let browser;
try {
  await vite.listen();
  const origin = new URL(vite.resolvedUrls.local[0]).origin;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 },
    locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack));
  await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !['GET', 'HEAD'].includes(route.request().method())) return route.abort();
    if (url.pathname === '/client-gumps.json') return route.fulfill({ json: definitions });
    if (url.pathname.startsWith('/custom/')) return route.fulfill({ status: 404 });
    return route.continue();
  });
  await page.goto(origin + '/?runtimeAudit=1&graphicsVersion=classic', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!globalThis.__uo?.gc?.scene, undefined, { timeout: 60_000 });
  const result = await page.evaluate(async entries => {
    const [{ assets }, { UIManager }, { uiManagerInstance }, { bus }, { camera }, { profile },
      { clientGumpDefinitions: layouts, controlAtPath }] = await Promise.all([
      import('/src/assets/asset-manager.js'), import('/src/ui/ui-manager.js'),
      import('/src/ui/ui-manager-singleton.js'), import('/src/core/event-bus.js'),
      import('/src/renderer/camera.js'), import('/src/managers/profile-manager.js'),
      import('/src/managers/client-gump-definitions.js'),
    ]);
    const { gc, net, world } = globalThis.__uo;
    net.send = () => {};
    gc.app.ticker.stop();
    profile.set('ui.scale', 1);
    camera.userSizedW = 1280;
    camera.userSizedH = 840;
    camera.setViewport(innerWidth, innerHeight);
    await assets.init({ facet: 0, preloadAtlasPages: false });
    await document.fonts.ready;
    const ui = new UIManager(gc.ui);
    uiManagerInstance.set(ui);
    ui.setScale(1);
    const player = Object.assign(world.ensureMobile(0xc81000), {
      x: 1494, y: 1624, map: 0, body: 400, hue: 0x841c, name: 'Adventurer',
      isPlayer: true, equipment: new Map(), hits: 81, hitsMax: 96, stam: 72, stamMax: 80,
      mana: 33, manaMax: 54, str: 96, dex: 80, int: 54, gold: 448, weight: 67, maxWeight: 196,
    });
    world.player = player;
    for (const [layer, itemId] of [[3, 5899], [4, 5433], [5, 5399], [21, 3701]]) {
      world.equipOnMobile(player, layer, { serial: 0x41000000 + layer, itemId, hue: 0 });
    }
    const pack = player.equipment.get(21).serial;
    const serial = player.serial;
    const shop = { vendor: 1234, items: [
      { serial: 2001, itemId: 0x0f7a, amount: 8, description: 'Black Pearl', price: 4 },
      { serial: 2002, itemId: 0x0f82, amount: 5, description: 'Dragons Blood', price: 8 },
    ] };
    const args = {
      PaperdollGump: [serial, { renderer: gc.app.renderer, classicView: false }],
      HealthBarGump: [serial], ContainerGump: [pack], TextContainerGump: [pack],
      GridLootGump: [pack], OpenedCorpseGump: [pack], NameOverheadPopupGump: [serial],
      BulletinBoardGump: [pack], HouseCustomizationGump: [pack], MahjongGump: [pack],
      TradingGump: [{ containerSerial: pack, otherSerial: 22, ourSerial: 23, partnerName: 'Merchant' }],
      SpellbookGump: [pack, 0x08ac], SkillButtonGump: [{ id: 21, name: 'Hiding' }],
      UseSpellButtonGump: [{ id: 4, name: 'Heal', icon: 0x8c3 }],
      UseAbilityButtonGump: ['primary', { name: 'Primary' }],
      ColorPickerGump: [{ onResolve() {} }], MacroButtonGump: [{ name: 'Macro', actions: [] }],
      QuestionGump: [{ text: 'Continue?' }], SplitMenuGump: [{ maxAmount: 10 }],
      TextEntryDialogGump: [{ serial, prompt: 'Enter a name' }],
      PopupMenuGump: [{ serial, entries: [{ responseId: 1, cliloc: 3006103, flags: 0 }] }],
      MessageBoxGump: [{ text: 'Message', cancel: 'Cancel', onResolve() {} }],
      BookGump: [{ serial, title: 'Book', author: 'Scribe', pageCount: 2 }],
      ProfileGump: [{ serial, header: 'Profile' }], PetTrainingGump: [{ availablePoints: 8 }],
      BuyShopGump: [structuredClone(shop)], SellShopGump: [structuredClone(shop)],
      LargeBodGump: [{ bod: { skill: 22, material: 'Cloth', reward: 'Gold', slots: [{ label: 'Shirt' }] } }],
      HouseACLGump: [{ payload: '1|Artisan|4/60|0/10||||owner|House|1|1|Excellent|0/2' }],
      GameSystemsGump: [{ systems: [{ id: 'delivery', name: 'Supply run', category: 'Trade', archetype: 'Delivery',
        difficulty: 2, durationMinutes: 10, clientMode: 'classic', summary: 'Take supplies to the inn.',
        reward: { gold: 80, tokens: 1 }, party: { min: 1, max: 4 }, stages: [{ name: 'Supply delivery' }] }] }],
    };
    const constructed = [], skipped = [];
    const modules = new Map();
    await Promise.all([...new Set(entries.map(row => row.source))].map(async source => {
      if (/^[\w-]+\.js$/.test(source)) modules.set(source, await import('/src/ui/gumps/' + source));
    }));
    for (const { className, source } of entries) {
      // These windows are opened by other controls or an event, not exported.
      if (className === 'JournalFilterEditorGump' || className === 'MenuGump') continue;
      const Constructor = modules.get(source)?.[className];
      if (!Constructor) { skipped.push([className, 'not exported']); continue; }
      const gump = new Constructor(...(args[className] ?? []));
      // Replace machine-specific counters before fitContentBounds measures them.
      if (className === 'NetworkStatsGump') {
        for (const { key, lbl } of gump._lines) lbl.setText(key);
      }
      if (className === 'ResourceDiagnosticsGump') {
        const fields = ['Frame time', 'Cache', 'Textures', 'Decode', 'Chunks', 'Streaming', 'Sprites', 'Memory', 'Latency'];
        gump._labels.forEach((label, index) => label.setText(fields[index]));
      }
      constructed.push(ui.addGump(gump));
    }
    const off = bus.on('gump:open', ({ gump }) => constructed.push(ui.addGump(gump)));
    constructed.find(g => g.constructor.name === 'JournalGump')._openFilterEditor();
    off();
    modules.get('menu-gump.js').installMenuGumpListener();
    bus.emit('menu:open', { dialogId: 1, menuId: 1, title: 'Menu', items: [{ label: 'Select' }] });
    constructed.push(ui.gumps.find(g => g.constructor.name === 'MenuGump'));
    bus.emit('skills:list', { skills: [{ id: 1, value: 613, base: 613, cap: 1000, lock: 0 },
      { id: 7, value: 552, base: 552, cap: 1000, lock: 0 }] });
    bus.emit('message:journal', { name: 'System', text: 'Welcome to Britannia.', ts: Date.now() });
    bus.emit('container:contents', { containerSerial: pack, items: [
      { serial: 0x41000121, itemId: 0x0f7a, amount: 8, gridX: 22, gridY: 28 },
      { serial: 0x41000122, itemId: 0x0f82, amount: 5, gridX: 84, gridY: 39 },
    ] });
    globalThis.samplesFixture = { constructed, skipped, layouts, controlAtPath };
    return constructed.length;
  }, definitions);
  assert.ok(result > 0);
  await page.waitForLoadState('networkidle');
  const { snapshots, skipped } = await page.evaluate(() => {
    const { constructed, skipped, layouts, controlAtPath } = globalThis.samplesFixture;
    const snapshots = [];
    for (const gump of constructed) {
      const snapshot = layouts.snapshot(gump);
      if (!snapshot?.controls.length || !snapshot.frame.width || !snapshot.frame.height) {
        skipped.push([gump.constructor.name, 'no static control tree']);
        continue;
      }
      // Keep original paths and class occurrences, even when skipping the
      // hundreds of controls hidden behind inactive spellbook pages.
      const hidden = new Set();
      snapshot.controls = snapshot.controls.filter(row => {
        const c = controlAtPath(gump, row.path);
        if (hidden.has(c.parent) || !row.visible || !c.node.visible) {
          hidden.add(c);
          return false;
        }
        const caption = c._cachedText ?? c._captionText;
        if (typeof caption === 'string' && caption.trim() && caption.length <= 48
          && !/\d+:\d+|\bundefined\b|\bNaN\b|https?:|\n/i.test(caption)) row.caption = caption;
        return true;
      });
      if (!snapshot.controls.length) { skipped.push([snapshot.className, 'empty view']); continue; }
      snapshots.push(snapshot);
    }
    return { snapshots, skipped };
  });
  console.log('Skipped:', skipped);
  console.log('Captured:', snapshots.reduce((n, row) => n + row.controls.length, 0), 'visible controls');
  for (const name of essentials) assert.ok(snapshots.some(row => row.className === name), 'Missing ' + name);
  const paperdoll = snapshots.find(s => s.className === 'PaperdollGump');
  assert.deepEqual([paperdoll.frame.width, paperdoll.frame.height], [412, 476]);
  assert.equal(new Set(snapshots.map(row => row.definitionId)).size, snapshots.length, 'Duplicate sample');
  for (const { className, controls } of snapshots) {
    const paths = new Set(controls.map(row => row.path));
    const ids = controls.map(row => row.controlId).filter(Boolean);
    assert.equal(paths.size, controls.length, className + ' has duplicate paths');
    assert.equal(new Set(ids).size, ids.length, className + ' has duplicate IDs');
    for (const row of controls) {
      const { path, x, y, width, height } = row;
      assert.ok([x, y, width, height].every(Number.isFinite), className + ' has invalid geometry at ' + path);
      if (path.includes('.')) assert.ok(paths.has(path.slice(0, path.lastIndexOf('.'))), className + ' lost a parent');
    }
  }
  assert.deepEqual(errors, []);
  const lines = snapshots.map(({ controls, ...snapshot }) =>
    '  ' + JSON.stringify(snapshot).slice(0, -1) + ',"controls":[\n    ' + controls.map(row => JSON.stringify(row)).join(',\n    ') + '\n  ]}');
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, '[\n' + lines.join(',\n') + '\n]\n');
  console.log('[studio-gump-samples]', snapshots.length, 'layouts written to', target);
} finally {
  await browser?.close();
  await vite.close();
}
