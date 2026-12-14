import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ORIGINALS_FILE, ORIGINALS_PAPERDOLL_FIT_PATH } from '../../apps/client/src/assets/original-art-index.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string' }, bundle: { type: 'string' }, presets: { type: 'boolean' } } });
assert.ok(values.out, 'Pass --out <directory> and optionally --bundle <staged bundle.json> or --presets');
const client = resolve(root, 'apps/client');
const output = resolve(values.out);
const staged = values.bundle ? resolve(values.bundle) : null;
const stageRoot = staged && dirname(staged);
const require = createRequire(resolve(client, 'package.json'));
const { chromium } = require('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const read = async file => JSON.parse(await readFile(file, 'utf8'));
const published = await read(resolve(client, 'public/custom/nodeuo-originals/index.json'));
const descriptors = staged ? (await read(staged)).paperdollFits : published.paperdollFits;
const resources = new Map();
if (stageRoot) {
  for (const [body, { file }] of Object.entries(descriptors)) {
    assert.equal(ORIGINALS_PAPERDOLL_FIT_PATH.exec(file)?.[1], body);
    const bytes = await readFile(resolve(stageRoot, `.${file}`));
    assert.ok(file.endsWith(`${createHash('sha256').update(bytes).digest('hex')}.json`), `Changed manifest ${file}`);
    resources.set(file, [bytes, 'application/json']);
    for (const { file: url } of Object.values(JSON.parse(bytes).paperdolls)) {
      assert.match(url, ORIGINALS_FILE);
      const local = resolve(stageRoot, `.${url}`);
      if (existsSync(local)) resources.set(url, [local, 'image/png']);
    }
  }
}

const human = [[1,3937],[3,5899],[4,5433],[5,5399,0x4058],[13,5055],[21,3701]];
const elf = female => [[1,11554],[2,7034],[3,5899],[4,12233],[7,12230],[10,12231],
  [13,female ? 12235 : 12229],[19,12232],[21,3701]];
const gargoyle = female => [[1,0x48ae],[3,female ? 0x42de : 0x41d8],[11,female ? 0x4261 : 0x4258],[21,3701]];
const fixtures = [[400,human],[605,elf(false)],[666,gargoyle(false)],
  [401,human],[606,elf(true)],[667,gargoyle(true)]];

const server = await createServer({ root: client, cacheDir: resolve(root, '.tmp/paperdoll-vite/geometric-qa'),
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  plugins: [{ name: 'paperdoll-qa-stage', configureServer(vite) {
    vite.middlewares.use((request, response, next) => {
      const entry = resources.get(new URL(request.url, 'http://127.0.0.1').pathname);
      if (!entry) return next();
      response.setHeader('content-type', entry[1]);
      if (Buffer.isBuffer(entry[0])) response.end(entry[0]);
      else createReadStream(entry[0]).pipe(response);
    });
  } }],
});

await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width:1220, height:760 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?runtimeAudit=1&graphicsVersion=originals`,
    { waitUntil: 'commit', timeout:60_000 });
  await page.waitForFunction(() => Boolean(globalThis.__uo?.gc?.scene), undefined, {timeout:60_000}).catch(cause => {
    throw new Error(`Client scene did not start: ${errors.join('; ')}`, {cause});
  });
  await page.evaluate(async ({descriptors, fixtures, replace}) => {
    const [{ assets }, { PaperdollGump, paperdollEquipment }, { renderPaperdollPortrait }] = await Promise.all([
      import('/src/assets/asset-manager.js'), import('/src/ui/gumps/paperdoll-gump.js'),
      import('/src/ui/npc-paperdoll-portrait.js'),
    ]);
    await assets.init({ preloadAtlasPages: false });
    if (replace) assets._originalArt.paperdollFits = descriptors;
    const { gc, world, net } = globalThis.__uo;
    net.send = () => {};
    const dolls = new Map();
    for (const [body, equipment] of fixtures) {
      const serial = 0xc80000 + body;
      const actor = Object.assign(world.ensureMobile(serial), { serial, body, hue:body < 666 ? 0x841c : 0,
        name:`Paperdoll ${body}`, equipment:new Map() });
      if (body === 605) world.player = actor;
      for (const [layer,itemId,hue=0] of equipment) {
        world.equipOnMobile(actor, layer, { serial:0x41000000 + body*32 + layer, itemId, hue });
      }
      const doll = new PaperdollGump(serial, { x:60, y:60, renderer:gc.app.renderer });
      gc.ui.addChild(doll.node);
      dolls.set(body, doll);
    }
    const plate = (layer, pic) => ({ layer, item:pic.equipment?.itemId, gump:pic.gumpId, hue:pic.hue,
      file:pic._tex?._uoGfxV2File ?? null, ready:Boolean(pic._tex && pic.node.visible),
      dyeMode:pic._tex?._uoDyeMode ?? null,
      origin:[pic.x,pic.y], spriteOrigin:[pic._sprite?.x,pic._sprite?.y],
      spriteSize:[pic._sprite?.width,pic._sprite?.height], density:pic._tex?.source?.resolution });
    const state = body => {
      const doll = dolls.get(body);
      const layers = [[0,doll._body],...doll._slots].sort((a,b) => doll.node.getChildIndex(a[1].node) - doll.node.getChildIndex(b[1].node));
      return { body, fit:doll._originalPaperdollFit?.file, registration:doll._originalPaperdollFit?.registration,
        layers:layers.map(([layer,pic]) => plate(layer,pic)) };
    };
    function capture(body, layer) {
      const doll = dolls.get(body);
      const keep = layer === null
        ? [doll._body, ...[...doll._slots].filter(([slot]) => slot !== 21).map(([,pic]) => pic)]
        : [layer === 0 ? doll._body : doll._slots.get(layer)];
      const visible = new Set(keep.map(pic => pic.node));
      const old = doll.node.children.map(child => [child,child.visible]);
      try {
        for (const [child,wasVisible] of old) child.visible = wasVisible && visible.has(child);
        const frame = {copyTo(target) { return target.set(8,19,260,237); }};
        return gc.app.renderer.extract.canvas({ target:doll.node, frame, resolution:4 }).toDataURL();
      } finally {
        for (const [child,wasVisible] of old) child.visible = wasVisible;
      }
    }
    async function presets(body, keys) {
      const results = [];
      for (const key of keys) {
        const equipment = key.split('-').map(Number).map(itemId => ({itemId,layer:assets.tiledata.statics[itemId].layer}));
        const canvas = await renderPaperdollPortrait(gc.app.renderer, {body,equipment}, undefined, {crop:false});
        if (!canvas) throw new Error(`Missing preset ${body}/${key}`);
        const parts = paperdollEquipment({ body, equipment:new Map(equipment.map(item => [item.layer,item])) })
          .map(({layer,gumpId,eq}) => ({layer,gump:gumpId,item:eq.itemId}));
        results.push({ key, parts, size:[canvas.width,canvas.height], image:canvas.toDataURL() });
      }
      return results;
    }
    globalThis.paperdollContacts = { bodies:[...dolls.keys()], state, capture, presets };
  }, {descriptors, fixtures, replace:Boolean(staged)});
  await page.waitForFunction(() => globalThis.paperdollContacts.bodies.every(body => {
    const { registration, layers } = globalThis.paperdollContacts.state(body);
    return registration === 'front' && layers.every(layer => layer.ready);
  }), undefined, {timeout:45_000}).catch(async cause => {
    const state = await page.evaluate(() => globalThis.paperdollContacts.bodies.map(globalThis.paperdollContacts.state));
    throw new Error(JSON.stringify(state), {cause});
  });
  await mkdir(output, { recursive:true });
  const frames = [];
  for (const [body,equipment] of fixtures) {
    const state = await page.evaluate(body => globalThis.paperdollContacts.state(body), body);
    assert.equal(state.fit, descriptors[body].file, `Wearer ${body} selected a different paperdoll fit`);
    assert.deepEqual(state.layers.map(layer => layer.layer).sort((a,b) => a-b),
      [0,...equipment.map(([layer]) => layer)].sort((a,b) => a-b));
    const directory = resolve(output, `${body}`);
    await mkdir(directory, { recursive:true });
    for (const layer of [null,...state.layers.map(part => part.layer).filter(layer => layer !== 21)]) {
      const image = await page.evaluate(({body,layer}) => globalThis.paperdollContacts.capture(body,layer), {body,layer});
      const png = Buffer.from(image.split(',')[1], 'base64');
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)], [1040,948]);
      await writeFile(resolve(directory,layer === null ? 'figure.png' : `layer-${layer}.png`), png);
    }
    frames.push(state);
  }
  const presets = [];
  if (values.presets) {
    await mkdir(resolve(output,'presets'), { recursive:true });
    for (const [body] of fixtures) {
      const keys = Object.keys(published.wearableOutfits?.[body] ?? {});
      const captures = await page.evaluate(({body,keys}) => globalThis.paperdollContacts.presets(body,keys), {body,keys});
      for (const {key,parts,size,image} of captures) {
        const file = `presets/${body}-${key}.png`;
        await writeFile(resolve(output,file),Buffer.from(image.split(',')[1], 'base64'));
        presets.push({body,key,parts,size,file});
      }
    }
  }
  assert.deepEqual(errors, []);
  const report = { stageRoot, panel:{origin:[8,19],size:[260,237],density:4}, fixtures:frames, presets };
  await writeFile(resolve(output,'capture.json'),JSON.stringify(report,null,2)+'\n');
  console.log(`Captured ${frames.length} frontal figures at 1040×948 and ${presets.length} presets with observed layer ordering`);
} finally {
  await browser?.close();
  await server.close();
}
