import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer } from '../../apps/server/node_modules/ws/wrapper.mjs';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { config as serverConfig } from '../../apps/server/src/config.js';
import { World } from '../../apps/server/src/world/world.js';
import { NetState, Stage } from '../../apps/server/src/net/net-state.js';
import { AuthKeyRegistry } from '../../apps/server/src/net/auth.js';
import { buildHandlers, refreshSurroundings, gumps, handleNodeUOText,
  handleNodeUOFeatureRequest, cleanupNodeUOFeatureState } from '../../apps/server/src/net/handlers.js';
import { DayNightCycle } from '../../apps/server/src/day-night.js';
import { HouseRegistry } from '../../apps/server/src/systems/housing/houses.js';
import { HouseWards } from '../../apps/server/src/systems/housing/wards.js';
import { SpellComposerService } from '../../apps/server/src/systems/spells/composer.js';
import * as protocol from '../../packages/protocol/src/index.js';
import * as spells from '../../apps/server/src/systems/spells/index.js';
import { createScriptGameApi } from '../../apps/server/src/script-game-api.js';
import { registerItemScript, unregisterItemScript } from '../../apps/server/src/world/item-scripts.js';
import { buildSpellSchemaCodexScript } from '../../apps/scripts/src/items/scripts/functional/spell-schema.js';
import { CommandRegistry } from '../../apps/server/src/net/commands.js';
import { AccountDB } from '../../apps/server/src/net/accounts.js';
import registerGo from '../../apps/scripts/src/commands/go.js';
import registerCouncil from '../../apps/scripts/src/commands/system/council.js';
import * as maginciaPlants from '../../apps/server/src/systems/housing/magincia-plants.js';
import { pushCommandCatalogue } from '../../apps/server/src/net/handlers/command-catalogue.js';
import { mobileUpdate } from '../../packages/protocol/src/packets/mobile.js';
import { displayContextMenu } from '../../packages/protocol/src/packets/context-menu.js';

const distRoot = resolve('apps/client/dist');
assert.ok(existsSync(join(distRoot, 'index.html')), 'client dist missing; run build first');
const accountDir = mkdtempSync(join(tmpdir(), 'nodeuo-browser-e2e-'));
const world = new World();
const states = [];
const frames = [];
const cfg = { ...serverConfig, port: 0, logPackets: false, huffmanOutgoing: true, devAutoAccept: true };
const authKeys = new AuthKeyRegistry();
const handlers = buildHandlers();
const commands = new CommandRegistry();
const accounts = new AccountDB(accountDir);

// Only --wards opts the temporary shard into the real JSON session handshake.
// The default audit still runs with the regular binary UO handlers alone.
function houseMagicContext() {
  const houses = new HouseRegistry();
  const dayNight = new DayNightCycle(world);
  return {
    game:createScriptGameApi({ world, protocol }), protocol,
    houses, dayNight, wards: new HouseWards({ world, houses, dayNight }),
    spellComposer: new SpellComposerService(accountDir),
    handleNodeUOText, handleNodeUOFeatureRequest, cleanupNodeUOFeatureState,
  };
}
const houseMagic = process.argv.includes('--wards') ? houseMagicContext() : null;

const gameHttp = createServer();
const wss = new WebSocketServer({ server: gameHttp, path: '/game' });
wss.on('connection', (ws) => {
  ws.on('message',(data,binary)=>{
    if (frames.length<48 && binary) frames.push([data[0],data.length]);
  });
  const state = new NetState(ws, { world, authKeys, accounts, config: cfg, handlers, commands, id: states.length + 1,
    ...(houseMagic && { ...houseMagic, nodeUOTransportVersion: ws.protocol }) });
  states.push(state);
});
await new Promise((ok, fail) => { gameHttp.once('error', fail); gameHttp.listen(0, '127.0.0.1', ok); });
const gamePort = gameHttp.address().port;

const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'], ['.webp', 'image/webp'], ['.bin', 'application/octet-stream'], ['.wasm', 'application/wasm'],
]);
const web = createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
  const file = resolve(distRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!file.startsWith(distRoot + sep) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  const size = statSync(file).size;
  const headers = {
    'content-type': mime.get(extname(file)) ?? 'application/octet-stream',
    'cache-control': 'no-store',
    'accept-ranges': 'bytes',
  };
  const range = String(req.headers.range ?? '').match(/^bytes=(\d+)-(\d*)$/);
  if (range) {
    const start = Number(range[1]);
    const end = Math.min(size - 1, range[2] ? Number(range[2]) : size - 1);
    if (!Number.isSafeInteger(start) || start < 0 || start >= size || end < start) {
      res.writeHead(416, { ...headers, 'content-range': `bytes */${size}` }); res.end(); return;
    }
    res.writeHead(206, {
      ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1,
    });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': size });
  createReadStream(file).pipe(res);
});
await new Promise((ok, fail) => { web.once('error', fail); web.listen(0, '127.0.0.1', ok); });
const webUrl = `http://127.0.0.1:${web.address().port}`;

const browser = await chromium.launch({ headless: true });
// Matches the 2048x732 report so short-wide layout regressions (hotbar over
// canvas, undersized restored viewport) are exercised verbatim.
const context = await browser.newContext({ viewport: { width: 2048, height: 732 } });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
const clickTransition = (selector) => page.locator(selector).evaluate((element) => element.click());
const waitForRenderedWorld = async (position = null) => {
  await page.waitForFunction((expected) => {
    const player = globalThis.__uo?.world?.player;
    const tiles = globalThis.__uo?.gc?.scene?._tiles;
    if (!player || !tiles || !tiles._visibleChunkKeys?.size) return false;
    if (expected && (player.x !== expected.x || player.y !== expected.y || player.map !== expected.map)) return false;
    // TileRenderer exists before its asynchronous chunk population finishes.
    // Wait for what the screenshot will show, not a fixed disk/GPU delay.
    return [...tiles._visibleChunkKeys].every((key) => {
      const chunk = tiles.visuals.get(key);
      return chunk?.ready && !chunk._landReveal && !chunk._populateError;
    });
  }, position, { timeout: 30_000 }).catch(async (error) => {
    const rendering = await page.evaluate(() => {
      const tiles = globalThis.__uo?.gc?.scene?._tiles;
      const player = globalThis.__uo?.world?.player;
      return {
        player: player && { x: player.x, y: player.y, map: player.map },
        chunks: [...(tiles?._visibleChunkKeys ?? [])].map((key) => {
          const chunk = tiles.visuals.get(key);
          return { key, ready: chunk?.ready, revealing: !!chunk?._landReveal,
            error: String(chunk?._populateError ?? '') };
        }),
      };
    });
    console.error('[audit:world-readiness]', JSON.stringify({ rendering, pageErrors }));
    throw error;
  });
};
async function checkHouseMagic(state) {
  const { houses, wards, spellComposer } = houseMagic;
  const owner = state.mobile;
  const { x, y, z, map } = owner;
  const home = houses.place(owner, { x1: x - 3, x2: x + 3, y1: y - 3, y2: y + 3, map, z, title: 'Audit Academy' });
  const statue = world.createItem({ itemId: 0x1224, x: x + 1, y, z, map, movable: false, name: 'Stone statue' });
  home.lockdowns.add(statue.serial);
  const previousAccess = state.account.accessLevel;
  const book = page.getByRole('dialog', { name: 'Arcane Codex' });
  const status = book.locator('[role=status]');
  const seeItem = itemId => page.waitForFunction(({ serial, itemId }) =>
    globalThis.__uo.world.items.get(serial)?.itemId === itemId,
  { serial: statue.serial, itemId }, { timeout: 8000 });
  const submit = async (action, notice) => {
    const button = book.locator('[data-action=' + action + ']');
    assert.ok(await button.isEnabled(), action + ' unavailable: ' + await status.innerText());
    await button.click();
    await book.locator('[role=status]').filter({ hasText: /Bound to the house|Book refreshed/ })
      .or(book.locator('.ab-error')).first().waitFor({ timeout: 15000 });
    assert.match(await status.innerText(), notice);
  };
  try {
    assert.ok(state.supportsNodeUO('spell.composer'), 'server did not negotiate spell.composer');
    assert.ok(await page.evaluate(() => globalThis.__uo.net.supportsNodeUO('spell.composer')),
      'client did not negotiate spell.composer');
    refreshSurroundings(state);
    await seeItem(statue.itemId);
    state.account.accessLevel = 'Admin';
    assert.ok(spellComposer.open(state), 'server did not open an authoring session');
    await book.waitFor({ timeout: 10000 });
    await book.locator('[data-action=wards]').click();
    await book.locator('[data-effect=change]').click();
    await book.locator('[data-field=when]').selectOption('always');
    await book.locator('[data-field=name]').fill('Library lantern');
    assert.ok(await book.locator('[data-action=bind]').isDisabled(), 'a decoration must be selected first');
    await book.locator('input[data-pick=targets][value="' + statue.serial + '"]').check();
    await submit('bind', /Bound to the house/);
    assert.equal(home.wardRevision, 1);
    assert.equal(home.wards.length, 1);
    assert.equal(home.wards[0].name, 'Library lantern');
    assert.equal(home.wards[0].form, 'lantern');
    assert.deepEqual(home.wards[0].targets, [statue.serial]);
    wards.tick();
    await seeItem(0x0a15);
    assert.equal(statue.itemId, 0x1224, 'the illusion changed the source decoration');
    await submit('refresh', /Book refreshed/);
    assert.equal(await book.locator('[data-field=name]').inputValue(), 'Library lantern');
    assert.equal(home.wardRevision, 1, 'reloading should be read-only');
    if (process.env.UO_KEEP_AUDIT_SCREENSHOTS === '1') {
      await book.screenshot({ path: resolve('apps/client/.screenshots/runtime-audit/arcane-book.png') });
    }
    await book.locator('[data-field=enabled]').uncheck();
    await submit('bind', /Bound to the house/);
    assert.equal(home.wardRevision, 2);
    assert.equal(home.wards[0].enabled, false);
    wards.tick();
    await seeItem(0x1224);
    await book.locator('[data-action=close]').click();
    await book.waitFor({ state: 'hidden' });
    await checkCodex(state, book);
    console.log('[audit:wards] spell.composer negotiated, bound, reloaded, paused and original art restored');
  } catch (error) {
    console.error('[audit:wards]', { protocol: state.nodeUOProtocol, revision: home.wardRevision,
      notice: await status.textContent({ timeout: 500 }).catch(() => null), pageErrors });
    throw error;
  } finally { state.account.accessLevel = previousAccess; }
}
// Enter the graph from the physical starter book, publish over the negotiated
// channel, scribe as a player, drop on the book, then cast from the new page.
async function checkCodex(state, book) {
  const { spellComposer, game }=houseMagic;
  const user=state.mobile;
  const pack=game.inventory.findBackpack(user);
  const codex=[...world.items.values()].find(item=>item.script==='spell-schema-codex' && game.inventory.isInPack(item,user));
  assert.ok(codex&&pack,'missing starter book or pack');
  const script=buildSpellSchemaCodexScript({world,game,spellComposer,protocol,systems:{spells}});
  registerItemScript(script);
  state.account.accessLevel='Player';
  const action=key=>book.locator('[data-action='+key+']');
  const use=()=>{
    const packet=Buffer.alloc(5); packet[0]=6;
    packet.writeUInt32BE(codex.serial,1);
    handlers[6](state,packet);
  };
  try {
    use();
    await book.waitFor({timeout:6000});
    await book.locator('[data-template="0"]').click();
    await page.evaluate(()=>globalThis.__uo.gc.scene._ui.findGump(g=>g._toggleKey==='spell-composer')._publish());
    await page.waitForFunction(()=>globalThis.__uo.gc.scene._ui.findGump(g=>g._toggleKey==='spell-composer')?._spellId, null, {timeout:5000});
    const draft=[...spellComposer.drafts.values()].find(row=>row.name==='Signal flare');
    assert.ok(draft?.published);
    const letter=[...world.items.values()].find(item=>item.name==='a scroll of introduction');
    const blank=game.mobile.giveItem(user,{definitionId:'blank-scroll',artId:0x0e34,amount:1});
    await page.evaluate(()=>globalThis.__uo.gc.scene._ui.findGump(g=>g._toggleKey==='spell-composer')._showBook());
    await action('scribe').click();
    await book.locator('[role=status]').filter({hasText:'Scroll in your backpack'}).waitFor({timeout:6000});
    await action('close').click();
    assert.ok(!world.items.has(blank.serial));
    assert.ok(letter&&world.items.has(letter.serial),'the starter introduction letter was consumed');
    const scroll=[...world.items.values()].find(item=>item.customSpellId===draft.spellId);
    assert.ok(scroll && game.inventory.isInPack(scroll,user));
    state.openContainers.add(pack.serial);
    const lift=Buffer.alloc(7); lift[0]=7; lift.writeUInt32BE(scroll.serial,1); lift.writeUInt16BE(1,5);
    handlers[7](state,lift);
    const drop=Buffer.alloc(15); drop[0]=8; drop.writeUInt32BE(scroll.serial,1); drop.writeUInt32BE(codex.serial,11);
    handlers[8](state,drop);
    assert.deepEqual(codex.schemaSpells,[draft.spellId]);
    assert.ok(!world.items.has(scroll.serial));
    user.skills={26:120};
    user._weapon=null;
    user.mana=user.manaMax=100;
    use();
    await action('cast').waitFor({timeout:6000});
    if (process.env.UO_KEEP_AUDIT_SCREENSHOTS === '1') {
      await book.screenshot({path:resolve('apps/client/.screenshots/runtime-audit/grimoire.png')});
    }
    await action('cast').click();
    await book.waitFor({state:'hidden',timeout:6000});
    assert.equal(user.mana,100-draft.mana);
    assert.ok(user._castReadyAt>Date.now());
    console.log('[audit:codex] player published, scribed, learned and cast Signal flare with mana and recovery');
  } finally { unregisterItemScript(script.name); }
}

try {
  await page.goto(`${webUrl}?runtimeAudit=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#m-account', { timeout: 30_000 });
  const register = process.argv.includes('--register');
  if (register) await page.click('#m-register');
  await page.fill('#m-account', 'browser-audit');
  await page.fill('#m-password', 'audit-password');
  if (register) await page.fill('#m-confirm', 'audit-password');
  await page.locator('details summary').click();
  await page.fill('#m-host', '127.0.0.1');
  await page.fill('#m-port', String(gamePort));
  await page.click('#m-login');
  await page.waitForFunction(() => document.querySelector('#ss-next') || document.querySelector('#cs-new'), null, { timeout: 10_000 });
  await page.waitForTimeout(100);
  // Single-server shards may auto-advance while the selector is being
  // observed. Only click when the selection screen is still mounted.
  if (await page.locator('#cs-new').count() === 0 && await page.locator('#ss-next').count() > 0) {
    await clickTransition('#ss-next');
  }
  await page.waitForSelector('#cs-new', { timeout: 10_000 });
  await clickTransition('#cs-new');
  await page.waitForSelector('#cc-name');
  await page.fill('#cc-name', 'AuditHero');
  await clickTransition('#cc-next');
  await page.waitForSelector('.uo-prof-row');
  await page.locator('.uo-prof-row').first().click();
  await clickTransition('#cc-next');
  await page.waitForSelector('.uo-city-row');
  await page.locator('.uo-city-row').first().click();
  await clickTransition('#cc-finish');

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && !states.some((state) => state.mobile && state.stage === Stage.InWorld)) {
    await new Promise((ok) => setTimeout(ok, 50));
  }
  const state = states.find((entry) => entry.mobile && entry.stage === Stage.InWorld);
  if (!state?.mobile) {
    console.error('[audit:character-entry]', JSON.stringify({
      pageErrors, frames, stages: states.map(entry => ({stage:entry.stage,unread:entry._rx?.length})),
      client:await page.evaluate(()=>({sent:globalThis.__uo?.net?.stats?.packetsSent,queued:globalThis.__uo?.net?.ws?.bufferedAmount})),
      message: await page.evaluate(() => document.querySelector('#m-msg, #uo-loading-detail, .uo-login-surface')?.innerText?.slice(0,320)),
    }));
  }
  assert.ok(state?.mobile, 'browser did not create and enter a character');
  assert.equal(state.mobile.name, 'AuditHero');
  // The server can enter InWorld a moment before the browser has completed
  // its 5×5 terrain warm-up. Verify that the interim gateway is visibly
  // alive, then wait for the actual scene before sending gameplay input.
  const gatewayState = await page.evaluate(() => {
    const track = document.querySelector('#uo-loading-track');
    const fill = document.querySelector('#uo-loading-progress');
    const spinner = document.querySelector('.uo-loading-card .uo-spinner');
    if (!track || !fill) return null;
    return {
      now: Number(track.getAttribute('aria-valuenow')),
      detail: document.querySelector('#uo-loading-detail')?.textContent || '',
      fillTransform: window.getComputedStyle(fill).transform,
      spinnerAnimation: spinner ? window.getComputedStyle(spinner, '::before').animationName : '',
    };
  });
  if (gatewayState) {
    assert.ok(gatewayState.now >= 50 && gatewayState.now <= 100,
      `world gateway progress is not staged: ${JSON.stringify(gatewayState)}`);
    assert.ok(gatewayState.detail.length > 3, 'world gateway must expose the active loading stage');
    assert.notEqual(gatewayState.spinnerAnimation, 'none', 'world gateway spinner is frozen');
  }
  await page.waitForFunction(() => globalThis.__uo?.gc?.scene?._tiles, null, { timeout: 30_000 });
  // This isolated harness intentionally constructs an empty command registry
  // and does not run the full script/capability bootstrap. Inject the exact
  // cached payload shape used by the real 0xBF/0xA0 handler so access-gated
  // DOM behaviour is still exercised in a real browser.
  await page.evaluate(() => {
    const catalogue = {
      accessLevel: 'Admin',
      commands: [{ name: 'audit', help: 'browser audit command', access: 'Admin' }],
    };
    globalThis.__uo.world.commandCatalogue = catalogue;
    globalThis.__uo.bus.emit('shard:commands', catalogue);
  });
  await page.waitForFunction(() => {
    const catalogue = globalThis.__uo?.world?.commandCatalogue;
    const badge = document.querySelector('#uo-cmd-access');
    return catalogue?.accessLevel === 'Admin' && badge?.textContent === 'Admin';
  }, null, { timeout: 10_000 });
  const accessUi = await page.evaluate(async () => {
    const head = document.querySelector('#uo-cmd-head');
    const journalButton = document.querySelector('.uo-journal-open');
    const journalHead = document.querySelector('.uo-journal-head');
    const buttonRect = journalButton?.getBoundingClientRect();
    const headRect = journalHead?.getBoundingClientRect();
    const panel = document.querySelector('#uo-cmd-panel');
    const initiallyCollapsed = panel?.classList.contains('is-collapsed');
    head?.click();
    await new Promise((resolve) => setTimeout(resolve, 240));
    const expandedWidth = panel?.getBoundingClientRect().width;
    head?.click();
    await new Promise((resolve) => setTimeout(resolve, 240));
    const panelRect = document.querySelector('#uo-cmd-panel')?.getBoundingClientRect();
    const state = {
      initiallyCollapsed, expandedWidth,
      access: document.querySelector('#uo-cmd-access')?.textContent,
      debugHidden: document.querySelector('.uo-hud-panel')?.hidden,
      collapsed: panelRect ? [panelRect.width, panelRect.height] : null,
      collapsedGlyph: document.querySelector('#uo-cmd-collapse')?.textContent,
      journalCenterDelta: buttonRect && headRect
        ? Math.abs((buttonRect.top + buttonRect.height / 2) - (headRect.top + headRect.height / 2))
        : null,
    };
    return state;
  });
  assert.ok(accessUi.initiallyCollapsed, 'A new player starts with the Commands panel collapsed');
  assert.ok(accessUi.expandedWidth > 44, 'The Commands panel should expand on click');
  assert.equal(accessUi.access, 'Admin', `early admin catalogue was lost: ${JSON.stringify(accessUi)}`);
  assert.equal(accessUi.debugHidden, false, 'Debug must be visible for a staff account');
  assert.deepEqual(accessUi.collapsed?.map(Math.round), [44, 44], 'collapsed Commands button has invalid geometry');
  assert.equal(accessUi.collapsedGlyph, '⌘');
  assert.ok(accessUi.journalCenterDelta != null && accessUi.journalCenterDelta <= 1,
    `journal shortcut is not vertically centred: ${JSON.stringify(accessUi)}`);
  const playerDebugHidden = await page.evaluate(() => {
    globalThis.__uo.bus.emit('shard:commands', { accessLevel: 'Player', commands: [] });
    const hidden = document.querySelector('.uo-hud-panel')?.hidden;
    globalThis.__uo.bus.emit('shard:commands', globalThis.__uo.world.commandCatalogue);
    return hidden;
  });
  assert.equal(playerDebugHidden, true, 'Debug must stay hidden for Player access');
  await waitForRenderedWorld();
  if (houseMagic) await checkHouseMagic(state);
  if (process.argv.includes('--travel')) {
    // Use the real GM command only in the temporary world. Verify its
    // layout and callback over the network, including both page turns.
    const unregister = registerGo({ commands, world, gumps, protocol: { mobileUpdate } });
    page.on('console', m => { if (m.type() === 'error' || m.text().includes('[gump]')) console.error('[audit:travel]', m.text().slice(0, 256)); });
    const previousAccess = state.account.accessLevel;
    const clickTravel = async (label, buttonId, save = false) => {
      const match = await page.waitForFunction(({ label, buttonId }) => {
        const ui = globalThis.__uo.gc.scene?._ui;
        const menu = ui?.findGump(g => g.gumpSerial && g.children.some(c => c._cachedText?.startsWith(label)));
        if (!menu || menu.children.some(c => c._shimmer)) return false;
        const button = menu.children.find(c => c.buttonId === buttonId && c.normalGumpId);
        if (!button?._sprite) return false;
        const bounds = button.node.getBounds();
        const rect = menu.node.getBounds();
        const blocked = [...document.querySelectorAll('.uo-chatbar,.uo-journal-panel')].some(panel => {
          const r = panel.getBoundingClientRect();
          return r.width && r.height && rect.x < r.right && rect.y < r.bottom
            && rect.x + rect.width > r.left && rect.y + rect.height > r.top;
        });
        return { blocked,
          x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
          clip: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          id: menu.gumpSerial,
        };
      }, { label, buttonId }, { timeout: 30_000 }).catch(async error => {
        const observed = await page.evaluate(() => globalThis.__uo.gc.scene._ui.gumps.map(g => ({
          id: g.gumpSerial, type: g.type, labels: g.children.filter(c => c._cachedText).map(c => c._cachedText).slice(-5),
          buttons: g.children.filter(c => c.normalGumpId).map(c => [c.buttonId, !!c._sprite]).slice(-3),
          loading: g.children.filter(c => c._shimmer).length,
        })));
        console.error('[audit:travel]', JSON.stringify({ observed, pageErrors, active: [...state.activeGumps.keys()] }));
        throw error;
      });
      const { x, y, clip, id, blocked } = await match.jsonValue();
      assert.equal(blocked, false, `travel gump under chat or journal: ${JSON.stringify(clip)}`);
      assert.ok(state.activeGumps.has(id), 'client travel page must match an active server menu');
      if (save && process.env.UO_KEEP_AUDIT_SCREENSHOTS === '1') {
        await page.screenshot({ path: resolve('apps/client/.screenshots/runtime-audit/travel.png'), clip });
      }
      await page.mouse.click(x, y);
      await page.waitForFunction(old => !globalThis.__uo.gc.scene._ui.findGump(g => g.gumpSerial === old),
        id, { timeout: 5_000 });
    };
    try {
      state.account.accessLevel = 'GM';
      assert.ok(commands.dispatch('go', { state, sender: state.mobile, world }));
      await clickTravel('Page 1 of ', 2001, true);
      await clickTravel('Page 2 of ', 2000);
      await clickTravel('Page 1 of ', 100);
      await waitForRenderedWorld({ x: 1495, y: 1629, map: 1 });
      assert.deepEqual([state.mobile.x, state.mobile.y], [1495, 1629]);
      console.log('[audit:travel] ok next, previous, Britain');
    } finally {
      state.account.accessLevel = previousAccess;
      unregister();
    }
  }
  if (process.argv.includes('--travel')) {
    const unregister = registerCouncil({ world, commands, gumps, systems: { maginciaPlants } });
    const previousAccess = state.account.accessLevel;
    try {
      if (houseMagic) {
        pushCommandCatalogue(state);
        await page.waitForFunction(()=>globalThis.__uo.world.commandCatalogue?.commands?.some(c=>c.name==='council'));
        await page.keyboard.press('Alt+Shift+f');
        await page.locator('dialog.vf-book').waitFor({timeout:6000});
        await page.getByRole('button',{name:'Shard',exact:true}).click();
        await page.getByText('Chamber of the Seven Ports',{exact:true}).click();
      } else {
        state.account.accessLevel = 'Player';
        assert.ok(commands.dispatch('council',{state,sender:state.mobile,world}));
      }
      const council = async label => (await page.waitForFunction(label=>{
        const g=globalThis.__uo.gc.scene._ui.findGump(g=>g.gumpSerial===0x43495649);
        if (!g || !g.children.some(c=>c._rawText===label) || g.children.some(c=>c._shimmer)) return false;
        const b=g.children.find(c=>c.buttonId===1 && c.normalGumpId);
        if(!b?._sprite)return false;
        const r=b.node.getBounds();
        return {x:r.x+r.width/2,y:r.y+r.height/2};
      },label,{timeout:12000})).jsonValue();
      const position=await council('Join the register');
      if (process.env.UO_KEEP_AUDIT_SCREENSHOTS==='1') await page.screenshot({path:resolve('apps/client/.screenshots/runtime-audit/council.png')});
      await page.mouse.click(position.x,position.y);
      const again=await council('Start patrol');
      assert.equal(world._councils.towns.Britain.members.length,1);
      await page.mouse.click(again.x+100,again.y,{button:'right'});
      await page.waitForFunction(()=>!globalThis.__uo.gc.scene._ui.findGump(g=>g.gumpSerial===0x43495649),null,{timeout:6000});
      console.log('[audit:council] joined Britain via',houseMagic?'negotiated catalogue and Folio':'standard player gump');
    } finally { state.account.accessLevel=previousAccess;unregister(); }
  }
  const before = { x: state.mobile.x, y: state.mobile.y, direction: state.mobile.direction };
  // A fixed first step is not reliable: the canonical New Haven spawn can
  // legitimately have a blocked tile on one side. Exercise the CUO turn-then-
  // walk cadence in every cardinal direction until the server confirms a
  // coordinate change. Hold through the client's frame-driven walk pump:
  // a pair of short presses can both arrive before a busy render frame or
  // movement cooldown has completed. Keyboard input, 0x02 handling, cadence
  // and collision resolution still have to produce a server-confirmed step.
  const movementKeys = ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'];
  let after = before;
  for (const key of movementKeys) {
    await page.keyboard.down(key);
    try {
      const movementDeadline = Date.now() + 1_500;
      while (Date.now() < movementDeadline && state.mobile.x === before.x && state.mobile.y === before.y) {
        await new Promise((ok) => setTimeout(ok, 50));
      }
    } finally {
      await page.keyboard.up(key);
    }
    after = { x: state.mobile.x, y: state.mobile.y, direction: state.mobile.direction };
    if (after.x !== before.x || after.y !== before.y) break;
  }
  assert.ok(after.x !== before.x || after.y !== before.y,
    `keyboard movement produced no server-confirmed step: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);

  // Responsive workspace: the world mask must be centered with useful rails
  // on both sides instead of restoring the obsolete 680x480 top-left window.
  const viewport = await page.evaluate(() => {
    const c = globalThis.__uo?.camera;
    return c ? { x: c.viewX, y: c.viewY, w: c.viewW, h: c.viewH, screenW: innerWidth } : null;
  });
  assert.ok(viewport && viewport.x > 200 && viewport.screenW - viewport.x - viewport.w > 200,
    `game viewport is not centered between rails: ${JSON.stringify(viewport)}`);
  assert.ok(Math.abs(viewport.w / viewport.h - 1.6) < 0.03,
    `game viewport aspect drifted: ${JSON.stringify(viewport)}`);

  // Start RMB walking inside the world, then move the pointer into the left
  // rail. Movement must stay armed until mouseup.
  await page.mouse.move(viewport.x + viewport.w * 0.70, viewport.y + viewport.h * 0.65);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(8, viewport.y + viewport.h * 0.65, { steps: 4 });
  await page.waitForTimeout(150);
  const outsideWalk = await page.evaluate(() => ({
    held: !!globalThis.__uo?.gc?.scene?._mouseHeld,
    inside: !!globalThis.__uo?.gc?.scene?._mouseInside,
  }));
  await page.mouse.up({ button: 'right' });
  assert.deepEqual(outsideWalk, { held: true, inside: true },
    'RMB walking must remain active after the pointer leaves the world viewport');

  // Exact coordinate regression from the reported Trinsic river artefact.
  // The screenshot remains as a human-inspectable audit artefact.
  state.mobile.x = 1914;
  state.mobile.y = 2861;
  state.mobile.z = 20;
  state.mobile.map = 1;
  world.sectors?.moveMobile?.(state.mobile);
  refreshSurroundings(state);
  await waitForRenderedWorld({ x: 1914, y: 2861, map: 1 });

  // Open a deterministic two-spell book through the same event path used by
  // the 0xBF/0x1B packet. This catches native-art sizing and page-coordinate
  // regressions without depending on the test character's starter items.
  await page.evaluate(() => {
    // Magery ids 61 and 62 (Summon Daemon / Earth Elemental) live in the
    // high half of the offset=1 bitmap at bits 28 and 29.
    globalThis.__uo.bus.emit('spellbook:content', {
      serial: 0x7f000001,
      offset: 1,
      hi: 0x30000000,
      lo: 0,
    });
    const book = globalThis.__uo.gc.scene?._ui?.findGump((g) => g.type === 'spellbook');
    book?.setPosition?.(270, 42);
    book?._gotoPage?.(5);
  });
  // Shimmers are intentional while the atlas streams in, but visual QA must
  // capture the resolved art rather than a random intermediate frame.
  await page.waitForFunction(() => {
    const book = globalThis.__uo.gc.scene?._ui?.findGump((g) => g.type === 'spellbook');
    if (!book) return false;
    const visit = (control) => {
      if (control && '_sprite' in control && control.gumpId != null
          && (!control._sprite || control._sprite._uoMissingAsset)) return false;
      return (control?.children ?? []).every(visit);
    };
    return visit(book);
  }, null, { timeout: 10_000 }).catch(async (error) => {
    const controls = await page.evaluate(() => {
      const book = globalThis.__uo.gc.scene?._ui?.findGump((g) => g.type === 'spellbook');
      const rows = [];
      const visit = (control) => {
        if ('_sprite' in control && control.gumpId != null) rows.push({
          type: control.constructor.name, gumpId: control.gumpId,
          sprite: !!control._sprite, shimmer: !!control._shimmer,
          visible: control.visible, nodeVisible: control.node?.visible,
          destroyed: control.node?.destroyed, showFallback: control._showFallback,
          page: control.page,
        });
        for (const child of control.children ?? []) visit(child);
      };
      if (book) visit(book);
      return rows;
    });
    console.error('[audit:spellbook-readiness]', JSON.stringify({ controls, pageErrors }));
    throw error;
  });

  const visualState = await page.evaluate(() => {
    const scene = globalThis.__uo.gc.scene;
    const book = scene?._ui?.findGump((g) => g.type === 'spellbook');
    const visuals = scene?._tiles?.visuals ?? scene?._tiles?._visuals ?? [];
    const chunks = visuals instanceof Map ? [...visuals.values()] : [...visuals];
    const waters = chunks.flatMap((chunk) => chunk?._water ?? []);
    const extremeLandMeshes = chunks.flatMap((chunk) => chunk?._sprites ?? [])
      .filter((sprite) => (sprite?._uoLandCornerDelta ?? 0) >= 25)
      .map((sprite) => [sprite._uoLandX, sprite._uoLandY, sprite._uoLandCornerDelta]);
    const first = waters[0]?.overlay;
    return {
      book: book ? {
        width: book.width,
        height: book.height,
        page: book._activePage,
        maxPage: book._maxPage,
        known: [...book._known],
        icons: book._icons.length,
        leftCorner: [book._cornerLeft?.x, book._cornerLeft?.y, book._cornerLeft?.width, book._cornerLeft?.height],
        rightCorner: [book._cornerRight?.x, book._cornerRight?.y, book._cornerRight?.width, book._cornerRight?.height],
      } : null,
      waterCount: waters.length,
      waterScale: first ? [first.scale.x, first.scale.y] : null,
      extremeLandMeshes,
    };
  });
  assert.deepEqual(visualState.book?.known, [61, 62], `spellbook mask mismatch: ${JSON.stringify(visualState)}`);
  assert.equal(visualState.book?.width, 406, 'spellbook must keep ClassicUO native width');
  assert.equal(visualState.book?.height, 229, 'spellbook must keep ClassicUO native height');
  assert.equal(visualState.book?.page, 5, 'spellbook detail spread should follow four Magery index spreads');
  assert.equal(visualState.book?.maxPage, 5, 'two known spells should share one detail spread');
  assert.equal(visualState.book?.icons, 2, 'spellbook must not build unknown spell detail icons');
  assert.deepEqual(visualState.book?.leftCorner, [50, 8, 37, 27], 'left page curl drifted from ClassicUO');
  assert.deepEqual(visualState.book?.rightCorner, [321, 8, 36, 27], 'right page curl drifted from ClassicUO');
  assert.ok(visualState.waterCount > 0, `no wet-static water overlays at Trinsic river: ${JSON.stringify(visualState)}`);
  assert.ok(visualState.extremeLandMeshes.some(([, , delta]) => delta >= 35),
    `Trinsic coastline cliff was flattened instead of meshed: ${JSON.stringify(visualState.extremeLandMeshes)}`);
  assert.ok(visualState.waterScale, 'animated water has no measurable overlay scale');

  // Verify the real server -> client 0xBF/0x14 wire layout.  The previous
  // v2 writer swapped/truncated cliloc and response id, which produced the
  // raw `#...` rows seen below Use.  Anchor coordinates originate in DOM
  // pixels and must be converted to logical UI coordinates exactly once.
  await page.evaluate(() => globalThis.__uo.bus.emit('popup:anchor', { x: 1240, y: 320 }));
  state.send(displayContextMenu({
    serial: state.mobile.serial,
    entries: [
      { responseId: 1, cliloc: 3006132, flags: 0 },
      { responseId: 2, cliloc: 1062761, flags: 0 },
    ],
  }));
  await page.waitForFunction(() => {
    const popup = globalThis.__uo.gc.scene?._ui?.findGump((g) => g.type === 'popup-menu');
    return popup?._labels?.length === 2;
  });
  const popupState = await page.evaluate(() => {
    const ui = globalThis.__uo.gc.scene?._ui;
    const popup = ui?.findGump((g) => g.type === 'popup-menu');
    return popup ? {
      labels: [...popup._labels],
      x: popup.x,
      y: popup.y,
      expected: ui.screenToLogical(1240, 320),
    } : null;
  });
  assert.deepEqual(popupState?.labels, ['Use', 'Properties'],
    `canonical context menu clilocs decoded incorrectly: ${JSON.stringify(popupState)}`);
  assert.ok(Math.abs(popupState.x - popupState.expected.x) <= 1
      && Math.abs(popupState.y - popupState.expected.y) <= 1,
  `context menu did not open at the click: ${JSON.stringify(popupState)}`);
  await page.waitForTimeout(250);
  const laterWaterScale = await page.evaluate(() => {
    const scene = globalThis.__uo.gc.scene;
    const visuals = scene?._tiles?.visuals ?? scene?._tiles?._visuals ?? [];
    const chunks = visuals instanceof Map ? [...visuals.values()] : [...visuals];
    const first = chunks.flatMap((chunk) => chunk?._water ?? [])[0]?.overlay;
    return first ? [first.scale.x, first.scale.y] : null;
  });
  assert.notDeepEqual(laterWaterScale, visualState.waterScale, 'water overlay should animate over time');
  const streamedAssets = await page.evaluate(() => {
    const resources = performance.getEntriesByType('resource');
    const summarize = (pattern) => {
      const rows = resources.filter((entry) => pattern.test(new URL(entry.name).pathname));
      return {
        requests: rows.length,
        decodedBytes: rows.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
        maxResponseBytes: Math.max(0, ...rows.map((entry) => entry.decodedBodySize || 0)),
      };
    };
    return {
      map: summarize(/\/map\d+\.bin$/),
      statics: summarize(/\/statics\d+\.bin$/),
    };
  });
  assert.ok(streamedAssets.map.requests > 0 && streamedAssets.map.maxResponseBytes <= 196 * 64,
    `map slabs were not range-streamed: ${JSON.stringify(streamedAssets)}`);
  assert.ok(streamedAssets.statics.requests > 0 && streamedAssets.statics.maxResponseBytes <= 512 * 1024,
    `statics slabs were not range-streamed: ${JSON.stringify(streamedAssets)}`);
  if (process.env.UO_KEEP_AUDIT_SCREENSHOTS === '1') {
    await page.screenshot({
      path: resolve('apps/client/.screenshots/runtime-audit/trinsic-coast-spellbook-1914-2861.png'),
      fullPage: true,
    });
  }
  if (process.env.UO_KEEP_AUDIT_SCREENSHOTS === '1') {
    const result = await page.evaluate(async () => {
      const times=[];
      const gl=globalThis.__uo.gc.app.renderer.gl;
      const info=gl?.getExtension('WEBGL_debug_renderer_info');
      const renderer=info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unreported';
      for (let i=0;i<32;i++) times.push(await new Promise(resolve=>requestAnimationFrame(resolve)));
      const samples=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
      return {renderer,p50:Math.round(samples[15]),p95:Math.round(samples[29])};
    });
    console.log('[audit:frame-ms] Trinsic coast',JSON.stringify(result));
  }
  assert.deepEqual(pageErrors, [], `client page errors: ${pageErrors.join('\n')}`);
} finally {
  await Promise.race([context.close(), new Promise((ok) => setTimeout(ok, 2_000))]);
  await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 2_000))]);
  wss.close();
  gameHttp.closeAllConnections?.(); gameHttp.close(); gameHttp.unref?.();
  web.closeAllConnections?.(); web.close(); web.unref?.();
  rmSync(accountDir, { recursive: true, force: true });
}

console.log(`[audit:client-server-e2e] ok sessions=${states.length} character=AuditHero movement=server-confirmed map=range-streamed`);
process.exit(0);
