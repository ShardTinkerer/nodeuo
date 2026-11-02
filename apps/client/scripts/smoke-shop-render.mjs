import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseline = process.argv.includes('--baseline');
const output = fileURLToPath(new URL(`../.screenshots/shop/${baseline ? 'baseline/' : ''}`, import.meta.url));
const itemIds = [0x0f0e, 0x13b9, 0x0f52];
const gumpIds = [0x870, 0x871, 0x872, 0x873, 0xfa8, 0xfaa];
const files = new Map();
const atlases = {};
// Read only the two manifests and the handful of PNG pages used by this
// fixture. Never initialize the world or scan the graphics regeneration tree.
for (const [kind, ids] of [['gump', gumpIds], ['static', itemIds.map(id => id + 0x4000)]]) {
  const manifest = JSON.parse(await readFile(new URL(`../public/assets/${kind}-atlas.json`, import.meta.url), 'utf8'));
  const tiles = Object.fromEntries(ids.map(id => {
    assert.ok(manifest.tiles[id], `real ${kind} atlas record ${id} is missing`);
    return [id, manifest.tiles[id]];
  }));
  atlases[kind] = { ...manifest, tiles };
  for (const page of new Set(Object.values(tiles).map(tile => tile.page))) {
    const name = `${kind}-atlas-${String(page).padStart(3, '0')}.png`;
    files.set(`/assets/${name}`, await readFile(new URL(`../public/assets/${name}`, import.meta.url)));
  }
}
const fixture = `
import { Application, Assets, Container, Sprite } from 'pixi.js';
import { BuyShopGump, SellShopGump } from '/src/ui/gumps/buy-gump.js';
import { UIManager } from '/src/ui/ui-manager.js';
import { uiManagerInstance } from '/src/ui/ui-manager-singleton.js';
import { assets } from '/src/assets/asset-manager.js';
import { net } from '/src/net/net-client.js';
import { world } from '/src/world/world.js';
import { bus } from '/src/core/event-bus.js';
import { tooltips } from '/src/managers/tooltip-manager.js';
const atlases = ${JSON.stringify(atlases)};
const itemIds = ${JSON.stringify(itemIds)};
assets.gumpAtlas = atlases.gump; assets.staticAtlas = atlases.static;
await Promise.all(Object.entries(atlases).flatMap(([kind, manifest]) =>
  [...new Set(Object.values(manifest.tiles).map(tile => tile.page))].map(async page => {
    const url = '/assets/' + kind + '-atlas-' + String(page).padStart(3, '0') + '.png';
    const texture = await Assets.load(url);
    texture.source.scaleMode = 'nearest';
    texture._uoAtlasPageKey = kind + ':' + page; texture._uoAtlasPageKind = kind; texture._uoAtlasPageUrl = url;
    assets._atlasPages.set(texture._uoAtlasPageKey, texture);
  })));
const app = new Application();
await app.init({ width: innerWidth, height: innerHeight, background: '#121b21',
  preference: 'webgl', autoStart: false, sharedTicker: false, resolution: 1 });
document.body.append(app.canvas);
const ui = new UIManager(app.stage); uiManagerInstance.set(ui); ui.setScale(1);
world.player = world.ensureMobile(0xca56); world.player.gold = 100000;
const sends = []; net.send = packet => { sends.push([...packet]); return true; };
let shop;
function open(isSell = false) {
  if (shop) ui.removeGump(shop);
  const items = Array.from({ length: 128 }, (_, index) => ({ serial: 0x40000100 + index,
    itemId: itemIds[index % itemIds.length], hue: 0, price: 5 + index,
    amount: index === 127 ? 65535 : 20 + index % 5,
    description: (index % 3 === 0 ? 'Potion' : index % 3 === 1 ? 'Longsword' : 'Dagger')
      + ' ' + String(index + 1).padStart(3, '0') + ' · Trinsic merchant stock' }));
  shop = ui.addGump(isSell ? new SellShopGump({ vendor: 0x1234, items }) : new BuyShopGump({ vendor: 0x1234, items }));
  shop.setPosition(Math.max(8, Math.floor((innerWidth - shop.width) / 2)), 76);
  for (const [index, line] of items.slice(0, 16).entries()) shop._addToBasket(line, index % 4 + 1);
  return shop;
}
function controls(control, result = []) {
  result.push(control);
  for (const child of control.children ?? []) controls(child, result);
  return result;
}
function ready() {
  return !!shop?._leftFrame?._sprite && !!shop?._rightFrame?._sprite
    && shop._stockRows.every(row => !!row._pic._sprite && !row._pic._sprite._uoMissingAsset)
    && [...shop._basketRows.values()].every(row => !!row._pic._sprite && !row._pic._sprite._uoMissingAsset)
    && controls(shop).filter(control => control.normalGumpId).every(control => !!control._sprite);
}
const rect = control => control ? { x: control.x, y: control.y, width: control.width, height: control.height } : null;
function geometry() {
  const buttons = [...new Set([
    ...controls(shop).filter(control => typeof control.onClick === 'function' && control._label),
    shop._acceptButton, shop._clearButton,
  ].filter(Boolean))];
  const icons = [...shop._stockRows.map(row => ({ row, viewportWidth: shop._left.width - 14 })),
    ...[...shop._basketRows.values()].map(row => ({ row, viewportWidth: shop._right.width - 14 }))]
    .map(({ row, viewportWidth }) => ({
    item: row._pic.itemId, rect: rect(row._pic), row: rect(row), viewportWidth,
    real: !!row._pic._sprite && !row._pic._sprite._uoMissingAsset,
  }));
  return { mode: shop.isSell ? 'sell' : 'buy', gump: rect(shop),
    leftFrame: rect(shop._leftFrame), rightFrame: rect(shop._rightFrame),
    left: rect(shop._left), right: rect(shop._right),
    leftTrack: shop._left._scrollbarGeometry?.() ?? { height: shop._left.height },
    search: rect(shop._search), qty: rect(shop._qtyInput),
    buttons: buttons.map(button => ({ ...rect(button), label: button._label?.text
      || (button === shop._acceptButton ? 'Accept' : button === shop._clearButton ? 'Clear' : ''),
      normalGumpId: button.normalGumpId, flat: button.flat })),
    total: rect(shop._totalLabel), result: rect(shop._resultLabel),
    stockRows: shop._stockRows.length, basketRows: shop._basketRows.size,
    leftScroll: shop._left.scrollY, rightScroll: shop._right.scrollY, icons };
}
const raw = new Container(); raw.visible = false;
for (const [index, id] of [0x870, 0x871, 0x872, 0x873].entries()) {
  const sprite = new Sprite(await assets.gumpTexture(id));
  sprite.position.set(20 + index % 2 * 303, 20 + Math.floor(index / 2) * 327);
  raw.addChild(sprite);
}
app.stage.addChild(raw);
open(false);
globalThis.__shopAudit = { app, ui, open, ready, geometry, sends, bus, get shop() { return shop; },
  transactions() { return sends.filter(packet => packet[0] === 0x3b || packet[0] === 0x9f); },
  clearHover() { tooltips.hide(); },
  async render() {
    // Pixi lazily creates Text/Graphics GPU resources on the first frame.
    // Advance real browser frames as the production ticker would, after the
    // atlas sprites are ready; a one-shot render can capture an empty list.
    await document.fonts.ready;
    for (let frame = 0; frame < 3; frame++) {
      app.renderer.render(app.stage);
      await new Promise(requestAnimationFrame);
    }
  }, controls,
  target(name) {
    const control = name === 'stock' ? shop._stockRows[0]
      : name === 'basket' ? [...shop._basketRows.values()][0]
      : name === 'stock-down' ? shop.children.find(control => control.width === 18 && control.height === 16
        && control.x === 233 && control.y === shop._leftFrame.y + 191)
      : name === 'left' ? shop._left : name === 'right' ? shop._right
      : name === 'Accept' ? shop._acceptButton
      : name === 'Clear' && shop._clearButton ? shop._clearButton
      : controls(shop).find(control => control._label?.text === name);
    if (!control) throw Error('Missing shop control: ' + name);
    const local = { x: Math.min(control.width / 2, 65), y: Math.min(control.height / 2, 18) };
    const global = control.node.toGlobal(local);
    return { x: global.x, y: global.y };
  },
  showRaw(show) { raw.visible = show; shop.node.visible = !show; app.renderer.render(app.stage); } };
`;
const compiled = await build({ root, configFile: false, publicDir: false, logLevel: 'error',
  define: { __APP_VERSION__: JSON.stringify('shop-audit') },
  build: { write: false, minify: false, target: 'es2022', rolldownOptions: {
    input: 'virtual:shop-fixture', output: { entryFileNames: 'shop-fixture.js' },
  } },
  plugins: [{ name: 'shop-render-fixture',
    resolveId(id) { if (id === 'virtual:shop-fixture') return '\0nodeuo-shop-fixture'; },
    load(id) { if (id === '\0nodeuo-shop-fixture') return fixture; },
  }],
});
for (const bundle of Array.isArray(compiled) ? compiled : [compiled])
  for (const entry of bundle.output) files.set(`/${entry.fileName}`, entry.type === 'chunk' ? entry.code : entry.source);
const html = '<!doctype html><meta charset="utf-8"><title>Real art shop audit</title>'
  + '<style>body{margin:0;overflow:hidden;background:#121b21}canvas{display:block}</style>'
  + '<script type="module" src="/shop-fixture.js"></script>';
const server = createServer((request, response) => {
  const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
  if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
  const body = pathname === '/' ? html : files.get(pathname);
  if (body == null) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': pathname === '/' ? 'text/html; charset=utf-8'
    : pathname.endsWith('.png') ? 'image/png' : 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
  response.end(body);
});
let browser;
const errors = [];
const reports = [];
const interactionReports = [];
async function click(page, name, options) {
  const point = await page.evaluate(name => globalThis.__shopAudit.target(name), name);
  await page.mouse.click(point.x, point.y, options);
}
async function exercise(page) {
  const result = {};
  await click(page, 'stock-down');
  result.arrowStep = await page.evaluate(() => globalThis.__shopAudit.shop._left.scrollY);
  await page.evaluate(() => globalThis.__shopAudit.shop._left.scrollTo(0));
  // Exercise UIManager wheel routing, rather than only calling ScrollArea.
  for (const name of ['left', 'right']) {
    const point = await page.evaluate(name => globalThis.__shopAudit.target(name), name);
    await page.mouse.move(point.x, point.y);
    if (name === 'right') await page.mouse.click(point.x, point.y);
    await page.mouse.wheel(0, 100000);
    await page.waitForFunction(name => globalThis.__shopAudit.shop[name === 'left' ? '_left' : '_right'].scrollY > 0, name);
    if (name === 'right') {
      const expected = await page.evaluate(() => {
        const { shop } = globalThis.__shopAudit;
        const y = shop._right.scrollY + Math.min(shop._right.height / 2, 18);
        return [...shop._basketRows].find(([, row]) => row.y <= y && row.y + row.height > y)?.[0];
      });
      await page.mouse.click(point.x, point.y);
      const selected = await page.evaluate(() => globalThis.__shopAudit.shop._selectedBasketKey);
      result.selectionAfterWheel = { expected, selected };
    }
  }
  result.scrolled = await page.evaluate(() => ({ left: globalThis.__shopAudit.shop._left.scrollY,
    right: globalThis.__shopAudit.shop._right.scrollY }));
  result.filter = await page.evaluate(() => {
    const { shop } = globalThis.__shopAudit;
    shop._search.setValue('not-sold-in-this-shop');
    const empty = { count: shop._stockRows.length, scroll: shop._left.scrollY };
    shop._search.setValue('128');
    const single = { count: shop._stockRows.length, scroll: shop._left.scrollY,
      serial: shop._stockRows[0]?.line.serial };
    shop._search.setValue('');
    shop._left.scrollTo(0);
    return { empty, single };
  });
  await click(page, 'Clear');
  result.cleared = await page.evaluate(() => ({ count: globalThis.__shopAudit.shop._basket.size,
    rows: globalThis.__shopAudit.shop._basketRows.size, scroll: globalThis.__shopAudit.shop._right.scrollY }));
  const beforeEmpty = await page.evaluate(() => globalThis.__shopAudit.transactions().length);
  await click(page, 'Accept');
  result.emptySent = await page.evaluate(before => globalThis.__shopAudit.transactions().length - before, beforeEmpty);
  await page.keyboard.down('Shift');
  await click(page, 'stock');
  await page.keyboard.up('Shift');
  result.shiftQuantity = await page.evaluate(() => [...globalThis.__shopAudit.shop._basket.values()][0]?.qty);
  result.quantities = await page.evaluate(() => {
    const { shop } = globalThis.__shopAudit;
    shop._qtyInput.setValue('9999'); shop._qtyInput.onSubmit();
    const clamped = [...shop._basket.values()][0]?.qty;
    const available = shop.items[0].amount;
    shop._qtyInput.setValue('2'); shop._qtyInput.onSubmit();
    const fullStackLine = shop.items.at(-1);
    shop._addToBasket(fullStackLine, 1);
    shop._qtyInput.setValue('65535'); shop._qtyInput.onSubmit();
    const fullStack = shop._basket.get(shop._lineKey(fullStackLine))?.qty;
    shop._removeFromBasket(shop._lineKey(fullStackLine), true);
    shop._addToBasket(shop.items[1], 3);
    return { clamped, available, fullStack,
      picks: [...shop._basket.values()].map(({ line, qty }) => ({ serial: line.serial, amount: qty })) };
  });
  const beforeSubmit = await page.evaluate(() => globalThis.__shopAudit.transactions().length);
  await click(page, 'Accept');
  await click(page, 'Accept');
  result.submission = await page.evaluate(before => {
    const { shop, transactions } = globalThis.__shopAudit;
    return { packets: transactions().slice(before), submitting: shop._submitting,
      disabled: !shop._acceptButton.acceptMouseInput };
  }, beforeSubmit);
  const pendingBefore = await page.evaluate(() => [...globalThis.__shopAudit.shop._basket.values()]
    .map(({ line, qty }) => ({ serial: line.serial, amount: qty })));
  await click(page, 'Clear');
  await click(page, 'stock');
  result.pendingMutations = await page.evaluate(before => {
    const { shop } = globalThis.__shopAudit;
    shop._qtyInput.setValue('19'); shop._qtyInput.onSubmit();
    return { before, after: [...shop._basket.values()].map(({ line, qty }) => ({ serial: line.serial, amount: qty })) };
  }, pendingBefore);
  // Out-of-stock is a recoverable authoritative refusal; a retry must work.
  result.retry = await page.evaluate(() => {
    const audit = globalThis.__shopAudit;
    audit.bus.emit('message:journal', { text: 'Out of stock.' });
    return { submitting: !!audit.shop._submitting, enabled: audit.shop._acceptButton.enabled,
      clickable: audit.shop._acceptButton.acceptMouseInput, before: audit.transactions().length };
  });
  await click(page, 'Accept');
  result.snapshot = await page.evaluate(() => {
    const audit = globalThis.__shopAudit;
    const submitted = audit.shop._submittedBasket.map(({ line, qty }) => ({
      serial: line.serial, amount: line.amount, qty,
    }));
    const retrySent = audit.transactions().length;
    // Deliberately corrupt the live presentation map after the packet was
    // sent. Confirmation must settle the immutable submitted quantities.
    audit.shop._basket.clear();
    audit.bus.emit('message:journal', { text: 'The goods are yours.' });
    return { submitted, retrySent, remaining: submitted.map(entry => ({ serial: entry.serial,
      amount: audit.shop.items.find(line => line.serial === entry.serial)?.amount ?? 0 })),
    empty: audit.shop._basket.size === 0, clickable: audit.shop._acceptButton.acceptMouseInput };
  });
  await page.evaluate(() => {
    const { shop } = globalThis.__shopAudit;
    shop._addToBasket(shop.items[0], 1); shop._addToBasket(shop.items[1], 1);
  });
  await click(page, 'basket', { button: 'right' });
  result.rightClick = await page.evaluate(() => ({ open: globalThis.__shopAudit.ui.gumps.includes(globalThis.__shopAudit.shop),
    count: globalThis.__shopAudit.shop._basket.size }));
  return result;
}
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.__shopAudit?.ready(), null, { timeout: 15_000 });
    if (width === 1280) {
      await page.evaluate(() => globalThis.__shopAudit.showRaw(true));
      await page.screenshot({ path: `${output}/native-art.png` });
      for (const [index, id] of ['0870', '0871', '0872', '0873'].entries()) {
        await page.screenshot({ path: `${output}/native-${id}.png`, clip: {
          x: 20 + index % 2 * 303, y: 20 + Math.floor(index / 2) * 327,
          width: 283, height: index % 2 ? 248 : 307,
        } });
      }
      await page.evaluate(() => globalThis.__shopAudit.showRaw(false));
    }
    for (const isSell of [false, true]) {
      if (isSell) await page.evaluate(() => globalThis.__shopAudit.open(true));
      await page.waitForFunction(() => globalThis.__shopAudit.ready());
      await page.mouse.move(2, 2);
      await page.evaluate(() => globalThis.__shopAudit.clearHover());
      await page.evaluate(() => globalThis.__shopAudit.render());
      const mode = isSell ? 'sell' : 'buy';
      await page.screenshot({ path: `${output}/${mode}-${width}.png` });
      const geometry = await page.evaluate(() => globalThis.__shopAudit.geometry());
      reports.push({ width, ...geometry });
      console.log('[smoke:shop-render]', JSON.stringify({ width, ...geometry, icons: undefined }));
      if (!baseline) {
        const interactions = await exercise(page);
        interactionReports.push({ width, mode, ...interactions });
        console.log('[smoke:shop-render] interactions', JSON.stringify({ width, mode, ...interactions }));
      }
    }
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ baseline, reports, interactionReports, errors }, null, 2));
  assert.deepEqual(errors, [], 'real shop rendering must not produce browser errors');
  assert.ok(reports.every(report => report.icons.every(icon => icon.real)), 'all shop item icons must use real local art');
  for (const report of interactionReports) {
    assert.equal(report.arrowStep, 38, 'a native down-arrow click must scroll exactly one row');
    assert.ok(report.selectionAfterWheel.expected, 'basket scroll must expose a selectable row at the pointer');
    assert.equal(report.selectionAfterWheel.selected, report.selectionAfterWheel.expected,
      'a click at the same pointer position after scrolling must select the newly visible basket row');
    assert.deepEqual(report.filter.empty, { count: 0, scroll: 0 }, 'an empty filter must clear the rows and clamp scrolling');
    assert.deepEqual(report.filter.single, { count: 1, scroll: 0, serial: 0x4000017f }, 'filtering from the bottom must show the sole match');
    assert.deepEqual(report.cleared, { count: 0, rows: 0, scroll: 0 }, 'Clear must empty the basket and reset its viewport');
    assert.equal(report.emptySent, 0, 'Accept with an empty basket must not send a transaction');
    assert.equal(report.shiftQuantity, 5, 'actual Shift+click must add five items');
    assert.equal(report.quantities.clamped, report.quantities.available, 'quantity must clamp to available stock');
    assert.equal(report.quantities.fullStack, 65535, 'quantity input must accept a full protocol-sized stack');
    assert.ok(report.submission.submitting && report.submission.disabled, 'Accept must wait for the authoritative response');
    assert.equal(report.submission.packets.length, 1, 'repeated Accept must not submit twice');
    const packet = Buffer.from(report.submission.packets[0]);
    assert.equal(packet[0], report.mode === 'buy' ? 0x3b : 0x9f);
    assert.equal(packet.readUInt16BE(1), packet.length, 'transaction packet length must match the wire payload');
    assert.equal(packet.readUInt32BE(3), 0x1234, 'transaction must address the selected vendor');
    if (report.mode === 'buy') assert.equal(packet[7], 2, 'buy packet must use the standard purchase flag');
    else assert.equal(packet.readUInt16BE(7), report.quantities.picks.length);
    const offset = report.mode === 'buy' ? 8 : 9;
    const stride = report.mode === 'buy' ? 7 : 6;
    assert.equal(packet.length, offset + report.quantities.picks.length * stride,
      'transaction must contain exactly the selected entries');
    for (const [index, pick] of report.quantities.picks.entries()) {
      const start = offset + index * stride;
      if (report.mode === 'buy') assert.equal(packet[start], 0x1a, 'buy entries must retain the vendor stock layer');
      assert.equal(packet.readUInt32BE(start + (report.mode === 'buy' ? 1 : 0)), pick.serial);
      assert.equal(packet.readUInt16BE(start + stride - 2), pick.amount);
    }
    assert.deepEqual(report.rightClick, { open: true, count: 1 }, 'right-click must remove the basket line and keep the shop open');
    assert.deepEqual(report.pendingMutations.after, report.pendingMutations.before,
      'add, Clear and quantity edits must not mutate a pending transaction');
    assert.ok(!report.retry.submitting && report.retry.enabled && report.retry.clickable,
      'out of stock must re-enable Accept for retry');
    assert.equal(report.snapshot.retrySent, report.retry.before + 1, 'retry must send exactly one new transaction');
    assert.ok(report.snapshot.empty && report.snapshot.clickable, 'success must clear the basket and restore Accept');
    assert.deepEqual(report.snapshot.remaining, report.snapshot.submitted.map(entry => ({
      serial: entry.serial, amount: entry.amount - entry.qty,
    })), 'success must settle submitted quantities even when the live basket was changed');
  }
  if (!baseline) for (const report of reports) {
    assert.deepEqual(report.leftFrame, { x: 0, y: 32, width: 283, height: 307 });
    assert.deepEqual(report.rightFrame, { x: 291, y: 32, width: 283, height: 248 });
    assert.equal(report.gump.width, 574); assert.equal(report.gump.height, 339);
    assert.ok(report.gump.x >= 0 && report.gump.x + report.gump.width <= report.width, 'shop must fit the viewport');
    assert.deepEqual(report.left, { x: 32, y: 96, width: 215, height: 170 }, 'stock must fit the native blank parchment');
    assert.deepEqual(report.right, { x: 315, y: 96, width: 223, height: 91 }, 'basket must end before the native total divider');
    assert.ok(report.leftTrack.height >= 127 && report.leftTrack.height <= 129,
      'stock scrollbar track must stop at the native lower arrow rather than cover instructions');
    assert.ok(report.search.y >= 0 && report.search.y + report.search.height <= report.leftFrame.y,
      'filter must sit above the authored shop title');
    assert.ok(report.qty.y >= 0 && report.qty.y + report.qty.height <= report.rightFrame.y,
      'quantity input must sit above the authored bill title');
    const accept = report.buttons.find(button => button.label === 'Accept');
    const clear = report.buttons.find(button => button.label === 'Clear');
    assert.ok(accept && clear, 'both native footer hotspots must be present');
    assert.deepEqual({ x: accept.x, y: accept.y, width: accept.width, height: accept.height },
      { x: 321, y: 230, width: 84, height: 36 }, 'Accept must cover the native seal/caption');
    assert.deepEqual({ x: clear.x, y: clear.y, width: clear.width, height: clear.height },
      { x: 491, y: 230, width: 45, height: 36 }, 'Clear must cover the native seal/caption');
    assert.ok(report.buttons.every(button => button.y + button.height <= report.rightFrame.y + report.rightFrame.height),
      'no extra button may sit below the native right pane');
    assert.ok(report.icons.every(icon => icon.rect.width <= 30 && icon.rect.height <= 30
      && icon.rect.x >= 0 && icon.rect.y >= 0
      && icon.rect.y + icon.rect.height <= icon.row.height
      && icon.row.width <= icon.viewportWidth),
    'real item art must fit the row and leave the scrollbar gutter free');
  }
  console.log(`[smoke:shop-render] ${baseline ? 'baseline captured' : 'rendered'}; screenshots ${output}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
