import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseline = process.argv.includes('--baseline');
const output = fileURLToPath(new URL(`../.screenshots/buttons/${baseline ? 'baseline/' : ''}`, import.meta.url));
const nativeIds = [0x481, 0x482, 0x483, 0x484, 0xfa5, 0xfa7, 0xfa8, 0xfaa,
  0xfab, 0xfad, 0xfb1, 0xfb3, 0x824, 0x825];
const ids = [...nativeIds, ...Array.from({ length: 9 }, (_, index) => 0xa28 + index)];
const manifest = JSON.parse(await readFile(new URL('../public/assets/gump-atlas.json', import.meta.url), 'utf8'));
const tiles = Object.fromEntries(ids.map(id => {
  assert.ok(manifest.tiles[id], `real gump atlas record 0x${id.toString(16)} is missing`);
  return [id, manifest.tiles[id]];
}));
const atlas = { ...manifest, tiles };
const files = new Map();
for (const page of new Set(Object.values(tiles).map(tile => tile.page))) {
  const name = `gump-atlas-${String(page).padStart(3, '0')}.png`;
  files.set(`/assets/${name}`, await readFile(new URL(`../public/assets/${name}`, import.meta.url)));
}
const fixture = `
import { Application, Assets, Container, Sprite, Text } from 'pixi.js';
import { Button } from '/src/ui/controls/button.js';
import { Gump } from '/src/ui/gump.js';
import { BankerGump } from '/src/ui/gumps/banker-gump.js';
import { ResurrectGump } from '/src/ui/gumps/resurrect-gump.js';
import { ChatChooseNameGump } from '/src/ui/gumps/chat-choose-name-gump.js';
import { ProfileGump } from '/src/ui/gumps/profile-gump.js';
import { PetTrainingGump } from '/src/ui/gumps/pet-training-gump.js';
import { TrickOrTreatGump } from '/src/ui/gumps/trick-or-treat-gump.js';
import { VvVRewardStoreGump } from '/src/ui/gumps/vvv-extra-gumps.js';
import { UIManager } from '/src/ui/ui-manager.js';
import { uiManagerInstance } from '/src/ui/ui-manager-singleton.js';
import { assets } from '/src/assets/asset-manager.js';
import { net } from '/src/net/net-client.js';
import { parseGumpLayout } from '/src/ui/gump-layout.js';
import { ScrollArea } from '/src/ui/controls/scroll-area.js';
const atlas = ${JSON.stringify(atlas)};
const nativeIds = ${JSON.stringify(nativeIds)};
assets.gumpAtlas = atlas;
await Promise.all([...new Set(Object.values(atlas.tiles).map(tile => tile.page))].map(async page => {
  const url = '/assets/gump-atlas-' + String(page).padStart(3, '0') + '.png';
  const texture = await Assets.load(url); texture.source.scaleMode = 'nearest';
  texture._uoAtlasPageKey = 'gump:' + page; texture._uoAtlasPageKind = 'gump'; texture._uoAtlasPageUrl = url;
  assets._atlasPages.set(texture._uoAtlasPageKey, texture);
}));
const app = new Application();
await app.init({ width: innerWidth, height: innerHeight, background: '#10181d',
  preference: 'webgl', autoStart: false, sharedTicker: false, resolution: 1 });
document.body.append(app.canvas);
const ui = new UIManager(app.stage); uiManagerInstance.set(ui); ui.setScale(1);
const packets = [], commands = [], responses = [];
ui.serverGumpResponder = (...args) => responses.push(args);
let clicks = 0;
net.send = packet => { packets.push([...packet]); return true; };
const network = { sendCommand(command) { commands.push(command); } };
let gump;
let raw;
function walk(control, result = []) {
  result.push(control); for (const child of control.children ?? []) walk(child, result); return result;
}
function caption(text, x, y, parent) {
  const label = new Text({ text, style: { fontFamily: 'sans-serif', fontSize: 12, fill: '#e2c88d' } });
  label.position.set(x, y); parent.addChild(label); return label;
}
function show(mode) {
  for (const old of [...ui.gumps]) ui.removeGump(old);
  if (raw) { raw.destroy({ children: true }); raw = null; }
  if (mode === 'native') {
    raw = new Container(); app.stage.addChild(raw);
    const columns = innerWidth >= 1000 ? 6 : 3;
    return Promise.all(nativeIds.map(async (id, index) => {
      const x = 20 + index % columns * 190, y = 20 + Math.floor(index / columns) * 190;
      const texture = await assets.gumpTexture(id);
      caption('0x' + id.toString(16) + ' · ' + texture.width + '×' + texture.height, x, y, raw);
      const sprite = new Sprite(texture); sprite.position.set(x, y + 24); raw.addChild(sprite);
    }));
  }
  if (mode === 'gallery') {
    gump = new Gump(); gump.setSize(innerWidth - 32, innerHeight - 32); gump.setPosition(16, 16);
    const families = [[0x481,0x482],[0x483,0x484],[0xfa8,0xfaa],[0xfab,0xfad],[0xfb1,0xfb3],[0x824,0x825]];
    const widths = [30,80,140,260];
    const columns = innerWidth >= 1000 ? 4 : 2;
    let y = 8;
    for (const [up, down] of families) {
      caption('0x' + up.toString(16) + ' / 0x' + down.toString(16), 0, y, gump.node); y += 22;
      for (const [index, width] of widths.entries()) {
        const button = new Button({ normalGumpId: up, pressedGumpId: down,
          width, height: 24, label: index === 0 ? 'OK' : index === 3 ? 'Accept resurrection · localized caption' : 'Write check' });
        button.setPosition(index % columns * 290, y + Math.floor(index / columns) * 40);
        button.onClick = () => { clicks++; };
        gump.add(button);
      }
      y += Math.ceil(widths.length / columns) * 40 + 16;
    }
    ui.addGump(gump); return;
  }
  gump = mode === 'banker' ? new BankerGump({ net: network, balance: 1250000 })
    : mode === 'resurrect' ? new ResurrectGump({ net: network, caster: 'Anastasia' })
    : mode === 'chat' ? new ChatChooseNameGump({ initial: 'Morgan' })
    : mode === 'pet' ? new PetTrainingGump({ net: network, petSerial: 0x1234, availablePoints: 1,
      tricks: [{ key: 'cheap', label: 'Cheap', cost: 1 }, { key: 'dear', label: 'Dear', cost: 2 },
        { key: 'known', label: 'Known', cost: 1 }], learned: ['known'] })
    : mode === 'treat' ? new TrickOrTreatGump({ net: network, candyCount: 50 })
    : mode === 'vvv' ? new VvVRewardStoreGump({ net: network, points: 300 })
    : new ProfileGump({ serial: 0xca57, header: 'Morgan', title: 'Citizen of Trinsic',
      body: mode === 'profile-readonly' ? Array.from({ length: 18 }, (_, index) =>
        'Profile line ' + (index + 1) + ': citizen of Trinsic.').join(String.fromCharCode(10))
        : 'A local profile editor using the common button control.', editable: mode !== 'profile-readonly' });
  ui.addGump(gump); gump.setPosition(Math.max(8, Math.floor((innerWidth - gump.width) / 2)), 76);
}
function buttons() { return raw ? [] : walk(gump).filter(control => control instanceof Button); }
function ready() {
  return !raw && buttons().every(button => button.flat || !!button._captionFace
    || !!button._sprite && !button._sprite._uoMissingAsset)
    && walk(gump).filter(control => control._slices).every(control => control._slices.every(Boolean));
}
async function render() {
  await document.fonts.ready;
  for (let frame = 0; frame < 3; frame++) { app.renderer.render(app.stage); await new Promise(requestAnimationFrame); }
}
function report() {
  return buttons().map(button => ({ id: button.normalGumpId, down: button.pressedGumpId, label: button._label.text,
    width: button.width, height: button.height, explicit: button._explicitSize,
    captionFace: !!button._captionFace,
    texture: button._sprite ? { width: button._sprite.texture.width, height: button._sprite.texture.height,
      scaleX: button._sprite.scale.x, scaleY: button._sprite.scale.y } : null,
    text: { width: button._label.width, height: button._label.height, x: button._label.x, y: button._label.y } }));
}
function interactive() {
  return buttons().find(button => button.normalGumpId === 0x481 && button.width === 140);
}
function interactiveState() {
  const button = interactive();
  const point = button.node.toGlobal({ x: 0, y: 0 });
  return { hovered: button._hovered, pressed: button._pressed, width: button.width, height: button.height,
    clip: { x: point.x, y: point.y, width: button.width, height: button.height }, clicks };
}
async function nativeProbe() {
  const original = assets.gumpTexture;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  assets.gumpTexture = function(id) { return id === 0xfa5
    ? gate.then(() => original.call(this, id)) : original.call(this, id); };
  let parsed;
  try {
    parsed = parseGumpLayout({ layout: '{ page 0 }{ button 20 20 4005 4007 1 0 7 }',
      textLines: [], serverSerial: 0x1234, gumpSerial: 42, x: 20, y: 900 });
    ui.addGump(parsed);
    const button = walk(parsed).find(control => control instanceof Button);
    const before = { width: button.width, height: button.height, x: button.x, y: button.y };
    release(); await render();
    const loaded = { width: button.width, height: button.height, x: button.x, y: button.y };
    button.onMouseDown(0); await render();
    const pressed = { width: button.width, height: button.height, x: button.x, y: button.y };
    const pressedTexture = button._sprite?.texture;
    button.onMouseUp(0); await render();
    const released = { width: button.width, height: button.height, x: button.x, y: button.y };
    return { before, loaded, pressed, released, explicit: button._explicitSize,
      captionFace: !!button._captionFace, label: button._label.text,
      normalReal: !!button._sprite && !button._sprite._uoMissingAsset,
      pressedReal: !!pressedTexture && pressedTexture !== button._sprite?.texture };
  } finally { release(); assets.gumpTexture = original; if (parsed) ui.removeGump(parsed); }
}
async function iconProbe() {
  const holder = new Gump(); holder.setPosition(20, 960); holder.setSize(280, 60);
  const button = holder.add(new Button({ normalGumpId: 0x824, pressedGumpId: 0x825, width: 80, height: 30 }));
  const optOut = holder.add(new Button({ normalGumpId: 0xfa8, pressedGumpId: 0xfaa,
    width: 140, height: 24, label: 'Explicit native opt-out', artMode: 'native' }));
  optOut.setPosition(100, 0);
  ui.addGump(holder);
  const capture = control => ({ width: control.width, height: control.height, captionFace: !!control._captionFace,
    face: control._sprite ? { x: control._sprite.x, y: control._sprite.y, width: control._sprite.width,
      height: control._sprite.height, scaleX: control._sprite.scale.x, scaleY: control._sprite.scale.y } : null });
  try {
    await render(); const normal = capture(button), nativeCaption = capture(optOut);
    button.onMouseDown(0); await render(); const pressed = capture(button);
    button.onMouseUp(0); await render(); return { normal, pressed, nativeCaption };
  } finally { ui.removeGump(holder); }
}
globalThis.__buttonAudit = { app, ui, show, ready, render, buttons, report, packets, commands, responses, assets,
  profileLayout() {
    const scrolls = walk(gump).filter(control => control instanceof ScrollArea);
    return { editable: !!gump._editor, scrolls: scrolls.length,
      editor: gump._editor ? { x: gump._editor.x, y: gump._editor.y, width: gump._editor.width, height: gump._editor.height } : null,
      lines: scrolls.map(scroll => scroll.children.length), contentHeights: scrolls.map(scroll => scroll.contentHeight) };
  },
  availabilityState() {
    return { commands: [...commands], responses: responses.length, packets: packets.length,
      open: ui.gumps.includes(gump), buttons: (ui.gumps.includes(gump) ? buttons() : []).map((button, index) => {
        const point = button.node.toGlobal({ x: button.width / 2, y: button.height / 2 });
        return { index, enabled: button.enabled !== false, label: button._label.text, point: { x: point.x, y: point.y } };
      }) };
  },
  Button, Gump, interactive, interactiveState, nativeProbe, iconProbe };
await show('banker');
`;
const compiled = await build({ root, configFile: false, publicDir: false, logLevel: 'error',
  define: { __APP_VERSION__: JSON.stringify('button-audit') },
  build: { write: false, minify: false, target: 'es2022', rolldownOptions: {
    input: 'virtual:button-fixture', output: { entryFileNames: 'button-fixture.js' },
  } }, plugins: [{ name: 'button-render-fixture',
    resolveId(id) { if (id === 'virtual:button-fixture') return '\0nodeuo-button-fixture'; },
    load(id) { if (id === '\0nodeuo-button-fixture') return fixture; },
  }],
});
for (const bundle of Array.isArray(compiled) ? compiled : [compiled])
  for (const entry of bundle.output) files.set(`/${entry.fileName}`, entry.type === 'chunk' ? entry.code : entry.source);
const html = '<!doctype html><meta charset="utf-8"><title>Real button art audit</title>'
  + '<style>body{margin:0;overflow:hidden;background:#10181d}canvas{display:block}</style>'
  + '<script type="module" src="/button-fixture.js"></script>';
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
let page;
const errors = [], reports = [], interactions = [], availability = [];
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.__buttonAudit?.ready(), null, { timeout: 15_000 });
    for (const mode of ['native', 'gallery', 'banker', 'resurrect', 'chat', 'profile', 'profile-readonly']) {
      await page.evaluate(mode => globalThis.__buttonAudit.show(mode), mode);
      if (mode !== 'native') await page.waitForFunction(() => globalThis.__buttonAudit.ready());
      await page.evaluate(() => globalThis.__buttonAudit.render());
      await page.screenshot({ path: `${output}/${mode}-${width}.png` });
      if (mode !== 'native') reports.push({ mode, width, buttons: await page.evaluate(() => globalThis.__buttonAudit.report()),
        profile: mode.startsWith('profile') ? await page.evaluate(() => globalThis.__buttonAudit.profileLayout()) : null });
      if (mode === 'gallery' && !baseline) {
        await page.mouse.move(2, 2);
        await page.evaluate(() => globalThis.__buttonAudit.render());
        const initial = await page.evaluate(() => globalThis.__buttonAudit.interactiveState());
        const hash = async name => {
          const png = await page.screenshot({ clip: initial.clip });
          await writeFile(`${output}/state-${name}-${width}.png`, png);
          return createHash('sha256').update(png).digest('hex');
        };
        const normalHash = await hash('normal');
        const point = { x: initial.clip.x + initial.width / 2, y: initial.clip.y + initial.height / 2 };
        await page.mouse.move(point.x, point.y);
        await page.evaluate(() => globalThis.__buttonAudit.render());
        const hovered = await page.evaluate(() => globalThis.__buttonAudit.interactiveState());
        const hoveredHash = await hash('hovered');
        await page.mouse.down(); await page.evaluate(() => globalThis.__buttonAudit.render());
        const pressed = await page.evaluate(() => globalThis.__buttonAudit.interactiveState());
        const pressedHash = await hash('pressed');
        await page.mouse.up(); await page.mouse.move(2, 2);
        await page.evaluate(() => globalThis.__buttonAudit.render());
        const released = await page.evaluate(() => globalThis.__buttonAudit.interactiveState());
        await page.mouse.move(point.x, point.y); await page.mouse.down();
        await page.evaluate(() => { globalThis.__buttonAudit.interactive().enabled = false; });
        await page.mouse.up();
        const disabledDuringPress = await page.evaluate(() => globalThis.__buttonAudit.interactiveState());
        await page.evaluate(() => { const button = globalThis.__buttonAudit.interactive(); button.enabled = false; button._draw(); });
        await page.evaluate(() => globalThis.__buttonAudit.render());
        const disabledHash = await hash('disabled');
        await page.mouse.click(point.x, point.y); await page.evaluate(() => globalThis.__buttonAudit.render());
        const disabled = await page.evaluate(() => globalThis.__buttonAudit.interactiveState());
        const native = await page.evaluate(() => globalThis.__buttonAudit.nativeProbe());
        const icon = await page.evaluate(() => globalThis.__buttonAudit.iconProbe());
        interactions.push({ width, initial, hovered, pressed, released, disabled, disabledDuringPress, native, icon,
          normalHash, hoveredHash, pressedHash, disabledHash });
      }
    }
    if (!baseline) for (const mode of ['pet', 'treat', 'vvv']) {
      await page.evaluate(mode => globalThis.__buttonAudit.show(mode), mode);
      await page.waitForFunction(() => globalThis.__buttonAudit.ready());
      await page.evaluate(() => globalThis.__buttonAudit.render());
      await page.screenshot({ path: `${output}/${mode}-${width}.png` });
      const before = await page.evaluate(() => globalThis.__buttonAudit.availabilityState());
      for (const button of before.buttons.filter(button => !button.enabled)) await page.mouse.click(button.point.x, button.point.y);
      const unavailable = await page.evaluate(() => globalThis.__buttonAudit.availabilityState());
      const enabled = before.buttons.find(button => button.enabled && button.label !== 'Close');
      assert.ok(enabled, `${mode}: fixture must include an available choice`);
      await page.mouse.click(enabled.point.x, enabled.point.y);
      const available = await page.evaluate(() => globalThis.__buttonAudit.availabilityState());
      availability.push({ mode, width, before, unavailable, available });
    }
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ baseline, reports, interactions, availability, errors }, null, 2));
  assert.deepEqual(errors, [], 'real button rendering must not produce browser errors');
  for (const report of reports) for (const button of report.buttons) {
    assert.ok(button.text.width <= button.width - 7 && button.text.height <= button.height - 3,
      `${report.mode}: button caption must fit the clickable bounds`);
  }
  for (const report of reports.filter(report => report.profile)) {
    if (report.mode === 'profile') {
      assert.ok(report.profile.editable && report.profile.scrolls === 0,
        'editable profiles must not draw a read-only ScrollArea underneath the editor');
      assert.deepEqual(report.profile.editor, { x: 12, y: 50, width: 376, height: 220 },
        'profile editor must occupy its full content field');
    } else {
      assert.ok(!report.profile.editable && report.profile.scrolls === 1,
        'read-only profiles must draw exactly one ScrollArea and no editor');
      assert.deepEqual(report.profile.lines, [18], 'read-only profile text must remain in its single scrolling list');
      assert.ok(report.profile.contentHeights[0] > 220, 'long read-only profiles must retain scrollable content');
    }
  }
  if (!baseline) {
    assert.ok(reports.every(report => report.buttons.every(button => button.captionFace)),
      'explicitly sized caption buttons must use the code-native face rather than stretch an icon');
    for (const states of interactions) {
      assert.ok(states.hovered.hovered && states.pressed.pressed, 'real mouse input must drive hover and pressed states');
      assert.ok(!states.released.hovered && !states.released.pressed, 'release/leave must restore the normal state');
      assert.equal(states.released.clicks, states.initial.clicks + 1, 'one mouse click must activate once');
      assert.equal(states.disabled.clicks, states.released.clicks, 'a disabled button must not invoke its overridden callback');
      assert.equal(states.disabledDuringPress.clicks, states.released.clicks, 'disabling during a press must cancel its callback');
      assert.ok(!states.disabledDuringPress.pressed, 'disabling during a press must clear the pressed state');
      assert.ok(!states.disabled.pressed, 'a disabled button must not become pressed');
      assert.notEqual(states.hoveredHash, states.normalHash, 'hover must change the rendered face');
      assert.notEqual(states.pressedHash, states.hoveredHash, 'press must change the rendered face');
      assert.notEqual(states.disabledHash, states.normalHash, 'disabled must have a distinct rendered state');
      for (const state of [states.hovered, states.pressed, states.released, states.disabled]) {
        assert.equal(state.width, states.initial.width); assert.equal(state.height, states.initial.height);
      }
      assert.deepEqual(states.native.before, { width: 30, height: 22, x: 20, y: 20 },
        'server button geometry must use native metadata before asynchronous texture arrival');
      for (const state of ['loaded', 'pressed', 'released']) assert.deepEqual(states.native[state], states.native.before,
        'native server button bounds must not jump during load or state changes');
      assert.ok(!states.native.explicit && !states.native.captionFace && states.native.label === ''
        && states.native.normalReal && states.native.pressedReal,
      'unlabeled server buttons must retain their real normal/pressed artwork');
      for (const icon of [states.icon.normal, states.icon.pressed]) {
        assert.ok(!icon.captionFace && icon.face, 'explicit unlabeled icon buttons must retain their real artwork');
        assert.equal(icon.width, 80); assert.equal(icon.height, 30);
        assert.ok(Math.abs(icon.face.scaleX - icon.face.scaleY) < 1e-6, 'native icons must scale proportionally');
        assert.ok(icon.face.x >= 0 && icon.face.y >= 0 && icon.face.x + icon.face.width <= 80.001
          && icon.face.y + icon.face.height <= 30.001, 'native icons must stay inside explicit clickable bounds');
      }
      assert.ok(!states.icon.nativeCaption.captionFace && states.icon.nativeCaption.face,
        'artMode native must preserve real artwork for an explicitly captioned control');
    }
    for (const state of availability) {
      assert.ok(state.before.buttons.some(button => !button.enabled), `${state.mode}: fixture must include unavailable choices`);
      assert.deepEqual(state.unavailable.commands, state.before.commands, `${state.mode}: unavailable choices must not send commands`);
      assert.equal(state.unavailable.responses, state.before.responses, `${state.mode}: unavailable choices must not send default replies`);
      assert.equal(state.unavailable.packets, state.before.packets, `${state.mode}: unavailable choices must not send packets`);
      assert.ok(state.unavailable.open, `${state.mode}: unavailable choices must not close the window`);
      assert.deepEqual(state.available.commands.slice(state.before.commands.length), [state.mode === 'pet' ? 'pet train cheap 1234'
        : state.mode === 'treat' ? 'trickortreat witch-hat' : 'vvv buy vvv-banner-virtue']);
      assert.equal(state.available.open, state.mode === 'vvv', `${state.mode}: available choice must follow its window lifecycle`);
    }
  }
  console.log(`[smoke:button-render] ${baseline ? 'baseline captured' : 'rendered'}; screenshots ${output}`);
} catch (error) {
  await writeFile(`${output}/failure.json`, JSON.stringify({ baseline, reports, interactions, availability, errors, error: error.stack }, null, 2));
  await page?.screenshot({ path: `${output}/failure.png` }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
