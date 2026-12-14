import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ORIGINALS_FILE, ORIGINALS_PAPERDOLL_FIT_PATH } from '../../apps/client/src/assets/original-art-index.js';
import sharp from '../../packages/extractor/safe-sharp.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const client = resolve(root, 'apps/client');
const publicRoot = resolve(client, 'public');
const require = createRequire(resolve(client, 'package.json'));
const { chromium } = require('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const { values } = parseArgs({ options: { out: { type: 'string' }, baseline: { type: 'string' },
  bundle: { type: 'string' }, 'check-grips': { type: 'boolean' } } });
assert.ok(values.out, 'Pass --out <directory> with optional --bundle <staged bundle or archived index>, --baseline <before directory>, and --check-grips');
assert.ok(!values['check-grips'] || values.baseline, 'Grip checks require --baseline');
const output = resolve(values.out);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = async file => JSON.parse(await readFile(file, 'utf8'));

const longsword = [1, 3937];
const heater = [2, 0x1b76];
const buckler = [2, 0x1b73];
const book = [1, 0x0efa];
const plateGloves = [7, 0x1414];
const halberd = [2, 0x143e];
const clothing = [[3, 5899], [4, 5433], [5, 5399], [13, 5055]];
const poses = {
  empty: [],
  sword: [longsword],
  shield: [heater],
  buckler: [buckler],
  'sword-shield': [longsword, heater],
  book: [book],
  'book-shield': [book, buckler],
  'gloves-empty': [plateGloves],
  'gloves-sword': [plateGloves, longsword],
  'two-handed': [halberd],
  'two-handed-conflict': [longsword, halberd],
};
const bodies = [400, 401];
const cases = bodies.flatMap(body => Object.entries(poses).map(([pose, equipment]) => ({
  id: `${body}-${pose}`, body, pose, equipment: [...clothing, ...equipment],
})));
const resources = new Map();
let descriptors = null;
if (values.bundle) {
  const file = resolve(values.bundle);
  descriptors = (await read(file)).paperdollFits;
  for (const body of bodies) {
    const url = descriptors?.[body]?.file;
    assert.equal(Number(ORIGINALS_PAPERDOLL_FIT_PATH.exec(url)?.[1]), body, `Missing fit for ${body}`);
    const staged = resolve(dirname(file), `.${url}`);
    const content = await readFile(existsSync(staged) ? staged : resolve(publicRoot, `.${url}`));
    assert.ok(url.endsWith(`${sha(content)}.json`), `Changed manifest ${url}`);
    resources.set(url, [content, 'application/json']);
    const fit = JSON.parse(content);
    assert.equal(fit.wearer, body);
    assert.equal(fit.registration, 'front');
    for (const { file: url } of Object.values(fit.paperdolls)) {
      assert.match(url, ORIGINALS_FILE);
      const local = resolve(dirname(file), `.${url}`);
      if (existsSync(local)) resources.set(url, [local, 'image/png']);
    }
  }
}

const server = await createServer({
  root: client,
  cacheDir: resolve(root, '.tmp/paperdoll-vite/grip-audit'),
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  plugins: [{ name: 'paperdoll-grip-audit', configureServer(vite) {
    vite.middlewares.use((request, response, next) => {
      const entry = resources.get(new URL(request.url, 'http://127.0.0.1').pathname);
      if (!entry) return next();
      response.setHeader('content-type', entry[1]);
      if (Buffer.isBuffer(entry[0])) response.end(entry[0]);
      else createReadStream(entry[0]).pipe(response);
    });
  } }],
});

async function open(browser, profile) {
  const page = await browser.newPage({ viewport: { width: 1220, height: 760 }, serviceWorkers: 'block' });
  const errors = [];
  const fitRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (ORIGINALS_PAPERDOLL_FIT_PATH.test(path)) fitRequests.push(path);
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?runtimeAudit=1&graphicsVersion=${profile}`,
    { waitUntil: 'commit', timeout: 60_000 });
  await page.waitForFunction(() => Boolean(globalThis.__uo?.gc?.scene), undefined, { timeout: 60_000 });
  await page.evaluate(async ({ cases, profile, descriptors }) => {
    const [{ assets }, { PaperdollGump }, { renderPaperdollPortrait }] = await Promise.all([
      import('/src/assets/asset-manager.js'), import('/src/ui/gumps/paperdoll-gump.js'),
      import('/src/ui/npc-paperdoll-portrait.js'),
    ]);
    await assets.init({ preloadAtlasPages: false });
    if (assets.graphicsVersion !== profile) throw new Error(`Expected ${profile}, received ${assets.graphicsVersion}`);
    if (descriptors) assets._originalArt = { ...assets._originalArt, paperdollFits: descriptors };
    await document.fonts.ready;
    const { gc, world, net } = globalThis.__uo;
    const fixtures = new Map();
    net.send = () => {};
    gc.app.ticker.stop();
    for (const [index, fixture] of cases.entries()) {
      const { id, body, pose, equipment } = fixture;
      const serial = 0xc71000 + index;
      const actor = Object.assign(world.ensureMobile(serial), { serial, body, hue: 0x841c, name: id, equipment: new Map() });
      for (const [layer, itemId] of equipment) {
        world.equipOnMobile(actor, layer, { serial: 0x41000000 + index * 32 + layer, itemId, hue: 0 });
      }
      if (pose === 'sword') world.player = actor;
      const gump = new PaperdollGump(serial, { x: 65, y: 80, renderer: gc.app.renderer });
      gc.ui.addChild(gump.node);
      fixtures.set(id, { actor, gump });
    }
    function state(id) {
      const { gump } = fixtures.get(id);
      const layers = [[0, gump._body], ...gump._slots].sort((a, b) => gump.node.getChildIndex(a[1].node) - gump.node.getChildIndex(b[1].node));
      return {
        fit: gump._originalPaperdollFit?.file ?? null,
        registration: gump._originalPaperdollFit?.registration ?? null,
        layers: layers.map(([layer, control]) => ({ layer, gumpId: control.gumpId, ready: Boolean(control._tex && control.node.visible),
          file: control._tex?._uoGfxV2File ?? null })),
        ready: (!gump._body._shimmer || gump._body._tex) && layers.every(([, control]) => Boolean(control._tex)),
      };
    }
    function figure(id, isolated = null) {
      const { gump } = fixtures.get(id);
      const chrome = [gump._frame, gump._title, ...gump._sideButtons, ...gump.children.filter(child => child.gumpId === 0x0071)];
      const target = isolated === 0 ? gump._body.node : gump._slots.get(isolated)?.node;
      const hide = isolated === null ? chrome.map(control => control?.node).filter(node => node?.visible)
        : gump.node.children.filter(node => node !== target && node.visible);
      const frame = { copyTo(rectangle) { return rectangle.set(8, 19, 260, 237); } };
      try {
        for (const node of hide) node.visible = false;
        return gc.app.renderer.extract.canvas({ target: gump.node, frame, resolution: 4 }).toDataURL();
      } finally {
        for (const node of hide) node.visible = true;
      }
    }
    async function portrait(id) {
      const { actor } = fixtures.get(id);
      const { body, hue, equipment } = actor;
      const canvas = await renderPaperdollPortrait(gc.app.renderer,
        { body, hue, equipment: [...equipment.values()] }, undefined, { crop: false });
      return canvas?.toDataURL() ?? null;
    }
    globalThis.gripAudit = { state, figure, portrait };
  }, { cases, profile, descriptors });
  return { page, errors, fitRequests };
}

async function store(dataUrl, directory, file) {
  assert.ok(dataUrl, `No ${file} image`);
  const png = Buffer.from(dataUrl.split(',')[1], 'base64');
  await writeFile(resolve(directory, file), png);
  return { file, size: [png.readUInt32BE(16), png.readUInt32BE(20)], sha256: sha(png) };
}

async function capture(browser, profile) {
  const { page, errors, fitRequests } = await open(browser, profile);
  const directory = resolve(output, profile);
  try {
    await mkdir(directory, { recursive: true });
    await page.waitForFunction(({ ids, profile }) => ids.every(id => {
      const current = globalThis.gripAudit.state(id);
      return current.ready && current.registration === (profile === 'originals' ? 'front' : null);
    }), { ids: cases.map(row => row.id), profile }, { timeout: 45_000 }).catch(async cause => {
      const states = await page.evaluate(ids => ids.map(id => [id, globalThis.gripAudit.state(id)]), cases.map(row => row.id));
      throw new Error(`${profile} captures unavailable: ${JSON.stringify(states)}`, { cause });
    });
    const rows = [];
    for (const test of cases) {
      const { id, pose } = test;
      const shot = await page.evaluate(async id => {
        const audit = globalThis.gripAudit;
        const state = audit.state(id);
        const parts = state.layers.filter(({ layer }) => [0, 1, 2, 7].includes(layer))
          .map(({ layer }) => [layer, audit.figure(id, layer)]);
        return { state, figure: audit.figure(id), portrait: await audit.portrait(id), parts };
      }, id);
      const held = shot.state.layers.map(layer => layer.layer).filter(layer => layer === 1 || layer === 2);
      if (pose === 'two-handed-conflict') assert.deepEqual(held, [2], 'A two-handed weapon must suppress the longsword');
      if (pose === 'sword-shield' || pose === 'book-shield') assert.deepEqual(held, [1, 2], `Both hand slots required in ${pose}`);
      if (profile === 'classic') assert.ok(shot.state.layers.every(layer => layer.file === null), `Classic art leak in ${id}`);
      else if (descriptors) assert.equal(shot.state.fit, descriptors[test.body].file);
      const figure = await store(shot.figure, directory, `${id}.png`);
      assert.deepEqual(figure.size, [1040, 948]);
      const portrait = await store(shot.portrait, directory, `${id}-portrait.png`);
      const parts = Object.fromEntries(await Promise.all(shot.parts.map(async ([layer, data]) =>
        [layer, await store(data, directory, `${id}-layer-${layer}.png`)])));
      rows.push({ ...test, ...shot.state, figure, portrait, parts });
    }
    assert.deepEqual(errors, []);
    if (profile === 'classic') assert.deepEqual(fitRequests, [], 'Classic requested an Originals fit');
    return rows;
  } finally {
    await page.close();
  }
}

const handBoxes = {
  left: [31, 107, 66, 144],
  right: [116, 117, 159, 159],
};
const handJoints = { 400: { left: [45, 121], right: [134, 130] },
  401: { left: [46.5, 121], right: [132, 132] } };
const toPixels = box => box.map(n => n * 4);
const sideFor = (x, y) => {
  for (const [side, box] of Object.entries(pixelBoxes)) {
    if (x >= box[0] && y >= box[1] && x < box[2] && y < box[3]) return side;
  }
  return null;
};
const pixelBoxes = Object.fromEntries(Object.entries(handBoxes).map(([key, box]) => [key, toPixels(box)]));

async function pixels(directory, sample) {
  assert.deepEqual(sample.size, [1040, 948]);
  return sharp(resolve(directory, 'originals', sample.file)).ensureAlpha().raw().toBuffer();
}

function pixelChanges(before, after) {
  const result = { outside: { changedRgba: 0, changedAlpha: 0 },
    left: { changedRgba: 0, removedFromSilhouette: 0, addedToSilhouette: 0 },
    right: { changedRgba: 0, removedFromSilhouette: 0, addedToSilhouette: 0 } };
  for (let i = 0; i < before.length; i += 4) {
    if (before[i] === after[i] && before[i + 1] === after[i + 1]
      && before[i + 2] === after[i + 2] && before[i + 3] === after[i + 3]) continue;
    const position = i / 4;
    const side = sideFor(position % 1040, Math.floor(position / 1040));
    const current = result[side ?? 'outside'];
    current.changedRgba++;
    const oldAlpha = before[i + 3];
    const newAlpha = after[i + 3];
    if (!side) current.changedAlpha += Number(oldAlpha !== newAlpha);
    else {
      current.removedFromSilhouette += Number(oldAlpha >= 128 && newAlpha < 32);
      current.addedToSilhouette += Number(oldAlpha < 32 && newAlpha >= 128);
    }
  }
  return result;
}

function opaqueBounds(pixels) {
  let left = 1040;
  let top = 948;
  let right = -1;
  let bottom = -1;
  let area = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 128) continue;
    const position = (i - 3) / 4;
    const x = position % 1040;
    const y = Math.floor(position / 1040);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    area++;
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1, area };
}

function holdContact(before, after, hand, side) {
  const [left, top, right, bottom] = pixelBoxes[side];
  const newlyRevealedRows = [];
  let newContact = 0;
  for (let y = top; y < bottom; y++) {
    let pixelsInRow = 0;
    for (let x = left; x < right; x++) {
      const i = (y * 1040 + x) * 4 + 3;
      if (before[i] >= 128 && after[i] < 32 && hand[i] >= 128) pixelsInRow++;
    }
    newContact += pixelsInRow;
    if (pixelsInRow >= 2) newlyRevealedRows.push(y);
  }
  const rowBands = [];
  let previous = -2;
  for (const y of newlyRevealedRows) {
    if (y === previous + 1) rowBands[rowBands.length - 1][1] = y;
    else rowBands.push([y, y]);
    previous = y;
  }
  return { newContact, rowBands };
}

function distalSilhouette(before, after, body, side) {
  const [x, y] = handJoints[body][side];
  const [left, , right, bottom] = pixelBoxes[side];
  const begin = side === 'left' ? left : (x + 4.25) * 4;
  const end = side === 'left' ? (x - 4.25) * 4 : right;
  const result = { oldTipPixels: 0, retainedOldTipPixels: 0 };
  for (let py = (y + 2.25) * 4; py < bottom; py++) {
    for (let px = begin; px < end; px++) {
      const i = (py * 1040 + px) * 4 + 3;
      if (before[i] < 128) continue;
      result.oldTipPixels++;
      result.retainedOldTipPixels += Number(after[i] >= 128);
    }
  }
  return result;
}

function shieldContact(body, shield, wearer) {
  const [x, y] = handJoints[wearer].right;
  const [left, top, right, bottom] = toPixels([x - 5, y - 5, x + 5, y + 5]);
  let overlap = 0;
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      const i = (py * 1040 + px) * 4 + 3;
      overlap += Number(body[i] >= 128 && shield[i] >= 128);
    }
  }
  return overlap;
}

async function auditGripPixels(baseline, candidate) {
  const before = resolve(values.baseline);
  const casePixels = [];
  const bodyPixels = [];
  const layerPixels = [];
  const books = [];
  const contact = [];
  const shields = [];
  for (const [i, row] of candidate.entries()) {
    const previous = baseline[i];
    const hasBook = row.pose === 'book' || row.pose === 'book-shield';
    const [oldFigure, newFigure] = await Promise.all([pixels(before, previous.figure), pixels(output, row.figure)]);
    casePixels.push({ id: row.id, hasBook, ...pixelChanges(oldFigure, newFigure) });
    assert.deepEqual(Object.keys(row.parts), Object.keys(previous.parts), `${row.id} changed the visible equipment slots`);
    for (const [layer, part] of Object.entries(row.parts)) {
      if (part.sha256 === previous.parts[layer].sha256) continue;
      const [oldPart, newPart] = await Promise.all([pixels(before, previous.parts[layer]), pixels(output, part)]);
      if (hasBook && layer === '1') {
        books.push({ id: row.id, before: opaqueBounds(oldPart), after: opaqueBounds(newPart) });
      } else {
        layerPixels.push({ id: row.id, layer, ...pixelChanges(oldPart, newPart) });
      }
    }
    if (row.pose === 'empty') {
      const [oldBody, newBody] = await Promise.all([pixels(before, previous.parts[0]), pixels(output, row.parts[0])]);
      bodyPixels.push({ body: row.body, ...pixelChanges(oldBody, newBody),
        distal: Object.fromEntries(['left', 'right'].map(side => [side, distalSilhouette(oldBody, newBody, row.body, side)])) });
    }
    if (['sword', 'book', 'gloves-sword'].includes(row.pose)) {
      const [oldHeld, newHeld, hand] = await Promise.all([pixels(before, previous.parts[1]),
        pixels(output, row.parts[1]), pixels(output, row.parts[row.pose === 'gloves-sword' ? 7 : 0])]);
      contact.push({ id: row.id, ...holdContact(oldHeld, newHeld, hand, 'left') });
    }
    if (['shield', 'buckler'].includes(row.pose)) {
      const [oldBody, oldShield, newBody, newShield] = await Promise.all([pixels(before, previous.parts[0]),
        pixels(before, previous.parts[2]), pixels(output, row.parts[0]), pixels(output, row.parts[2])]);
      shields.push({ id: row.id, before: shieldContact(oldBody, oldShield, row.body), after: shieldContact(newBody, newShield, row.body) });
    }
  }
  return { handBoxes, casePixels, bodyPixels, layerPixels, books, contact, shields };
}

function checkGripPixels(review, changes) {
  const unchanged = { changedRgba: 0, changedAlpha: 0 };
  for (const hand of review.bodyPixels) {
    assert.deepEqual(hand.outside, unchanged, `Body ${hand.body} changed outside the hands`);
    assert.ok(hand.left.removedFromSilhouette > 0 && hand.right.removedFromSilhouette > 0,
      `Old extended fingers are still visible on body ${hand.body}`);
    for (const [side, tip] of Object.entries(hand.distal)) {
      assert.ok(tip.oldTipPixels >= 16 && tip.retainedOldTipPixels <= tip.oldTipPixels * 0.3,
        `Body ${hand.body} retained its old distal silhouette on the ${side}`);
    }
  }
  assert.equal(review.books.length, 4, 'Both spellbook loadouts must reposition the book for each wearer');
  for (const { id, before, after } of review.books) {
    assert.ok(after.left < before.left && before.left - after.left <= 32 && Math.abs(after.top - before.top) <= 12,
      `${id} shifted the book away from the grip register`);
    assert.ok(Math.abs(after.width - before.width) <= 6 && Math.abs(after.height - before.height) <= 6
      && after.area >= before.area * 0.9 && after.area <= before.area * 1.1,
      `${id} changed the book size or lost part of the cover`);
  }
  for (const sample of review.layerPixels) {
    assert.deepEqual(sample.outside, unchanged, `${sample.id} layer ${sample.layer} changed outside the hands`);
  }
  for (const sample of review.casePixels) {
    if (!sample.hasBook) assert.deepEqual(sample.outside, unchanged, `${sample.id} changed outside the hands`);
    assert.deepEqual(changes[sample.id], { figure: true, portrait: true }, `${sample.id} did not update both render paths`);
  }
  for (const sample of review.contact) {
    assert.ok(sample.newContact >= 16, `${sample.id} does not expose a hand over the held item`);
  }
  for (const sample of review.shields) assert.ok(sample.after >= 16, `${sample.id} misses the hidden hand behind the shield`);
}

let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'msedge' });
  const profiles = {};
  for (const profile of ['originals', 'classic']) profiles[profile] = await capture(browser, profile);
  const report = { panel: { origin: [8, 19], size: [260, 237], density: 4 }, profiles };
  if (values.baseline) {
    const baseline = JSON.parse(await readFile(resolve(values.baseline, 'report.json'), 'utf8'));
    assert.deepEqual(report.panel, baseline.panel);
    assert.deepEqual(profiles.classic, baseline.profiles.classic, 'Classic figure, portrait, or routing changed');
    report.originalsChanges = Object.fromEntries(profiles.originals.map((row, i) => [row.id, {
      figure: row.figure.sha256 !== baseline.profiles.originals[i].figure.sha256,
      portrait: row.portrait.sha256 !== baseline.profiles.originals[i].portrait.sha256,
    }]));
    report.gripPixels = await auditGripPixels(baseline.profiles.originals, profiles.originals);
  }
  await writeFile(resolve(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (values['check-grips']) checkGripPixels(report.gripPixels, report.originalsChanges);
  console.log(JSON.stringify({ output, originalsCases: profiles.originals.length,
    classicCases: profiles.classic.length, comparedWithBaseline: Boolean(values.baseline) }));
} finally {
  await browser?.close();
  await server.close();
}
