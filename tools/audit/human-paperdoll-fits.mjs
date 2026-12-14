import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ORIGINALS_FILE, ORIGINALS_PAPERDOLL_FIT_PATH } from '../../apps/client/src/assets/original-art-index.js';
import sharp from '../../packages/extractor/safe-sharp.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { values } = parseArgs({options:{out:{type:'string'},bundle:{type:'string'},baseline:{type:'string'},'held-boots':{type:'boolean'}}});
assert.ok(values.out && values.bundle, 'Pass --out <directory> and --bundle <staged bundle.json>, optionally --baseline <index or bundle> or --held-boots');
const heldBoots = values['held-boots'];
const output = resolve(values.out);
const client = resolve(root, 'apps/client');
const publicRoot = resolve(client, 'public');
const require = createRequire(resolve(client, 'package.json'));
const { chromium } = require('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const read = async file => JSON.parse(await readFile(file, 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const live = await read(resolve(publicRoot, 'custom/nodeuo-originals/index.json'));
const joints = await read(resolve(root,'tools/content/nodeuo-originals-front-paperdoll-joints.json'));
const resources = new Map();
const bodies = [400,401];

async function loadBank(path, label) {
  const descriptors = path ? (await read(path)).paperdollFits : live.paperdollFits;
  const manifests = new Map();
  for (const body of bodies) {
    const url = descriptors?.[body]?.file;
    assert.equal(Number(ORIGINALS_PAPERDOLL_FIT_PATH.exec(url)?.[1]),body);
    const bundled = path && resolve(dirname(path), `.${url}`);
    const content = await readFile(bundled && existsSync(bundled) ? bundled : resolve(publicRoot, `.${url}`));
    assert.ok(url.endsWith(`${sha(content)}.json`), `Changed ${label} manifest ${url}`);
    resources.set(url,[content,'application/json']);
    const value = JSON.parse(content);
    assert.equal(value.wearer,body);
    assert.equal(value.registration,'front');
    manifests.set(body,value);
    for (const {file} of Object.values(value.paperdolls)) {
      assert.match(file,ORIGINALS_FILE);
      const local = path && resolve(dirname(path), `.${file}`);
      if (local && existsSync(local)) resources.set(file,[local,'image/png']);
    }
  }
  return {descriptors,manifests};
}

const baseline = await loadBank(values.baseline && resolve(values.baseline),'baseline');
const candidate = await loadBank(resolve(values.bundle),'candidate');
const shirt = [5,5399];
const mail = [13,5055];
const sword = [1,3937];
const boots = [3,5899];
const trousers = [4,5433];
const clothing = {shirt:[shirt], mail:[mail], combined:[shirt,mail]};
const guidance = heldBoots ? {sword:[sword],boots:[boots],'boots-over-pants':[boots,trousers]} : clothing;
const guided = [...Object.entries(guidance), ['native-witness',[sword,boots,trousers,shirt,mail]]];
const dyes = {neutral:{},dyed:heldBoots ? {3:0x02b8,5:0x4058,13:0x02b8} : {5:0x4058,13:0x02b8}};
const expectedRoutes = {400:{0:12,1:50618,3:50477,4:50431,5:50434,13:50538},401:{0:13,1:50618,3:60477,4:60431,5:60434,13:60538}};
const expectedNativeOrder = [0,5,4,3,13,1];
const throat = {400:{x:92,y:77},401:{x:92,y:80}};
const throatSurvey = {400:[88,75,96,82.75],401:[88,78,96,85]};
const shoulderSurvey = [[61,75,78,101],[106,75,128,102]];
const cuffSurvey = [[49,102,79,117],[106,102,135,117]];
const cases = bodies.flatMap(body => guided.flatMap(([variant,items]) => Object.entries(dyes).map(([dye,hues]) => ({
  id:`${body}-${variant}-${dye}`, body, variant, dye,
  equipment:items.map(([layer,item]) => [layer,item,hues[layer] ?? 0]),
}))));

const server = await createServer({root:client,cacheDir:resolve(root,'.tmp/paperdoll-vite/human-clothing-qa'),
  server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
  plugins:[{name:'human-paperdoll-audit',configureServer(vite) {
    vite.middlewares.use((request,response,next) => {
      const entry = resources.get(new URL(request.url,'http://127.0.0.1').pathname);
      if (!entry) return next();
      response.setHeader('content-type',entry[1]);
      if (Buffer.isBuffer(entry[0])) response.end(entry[0]);
      else createReadStream(entry[0]).pipe(response);
    });
  }}],
});

async function capture(browser,name,bank,profile,renderPresets) {
  const page = await browser.newPage({viewport:{width:1220,height:760},serviceWorkers:'block'});
  try {
    const errors = [], fitRequests = [];
    page.on('pageerror',error => errors.push(error.message));
    page.on('request',request => {
      const path = new URL(request.url()).pathname;
      if (ORIGINALS_PAPERDOLL_FIT_PATH.test(path)) fitRequests.push(path);
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?runtimeAudit=1&graphicsVersion=${profile}`,
      {waitUntil:'commit',timeout:60_000});
    await page.waitForFunction(() => Boolean(globalThis.__uo?.gc?.scene),undefined,{timeout:60_000}).catch(cause => {
      throw new Error(`Client scene did not start: ${errors.join('; ')}`,{cause});
    });
    await page.evaluate(async ({descriptors,cases,profile}) => {
      const [{assets},{PaperdollGump},{renderPaperdollPortrait}] = await Promise.all([
        import('/src/assets/asset-manager.js'),import('/src/ui/gumps/paperdoll-gump.js'),import('/src/ui/npc-paperdoll-portrait.js'),
      ]);
      await assets.init({preloadAtlasPages:false});
      if (assets.graphicsVersion !== profile) throw new Error(`Expected ${profile}, received ${assets.graphicsVersion}`);
      // Supplying the candidate pointers in Classic checks the profile gate as
      // well as the normal rendering path, where Classic omits this catalog.
      assets._originalArt = {...assets._originalArt,paperdollFits:descriptors};
      const {gc,world,net} = globalThis.__uo;
      net.send = () => {};
      gc.app.ticker.stop();
      const dolls = new Map();
      for (const [i,{id,body,equipment}] of cases.entries()) {
        const serial = 0xc80000 + i;
        const actor = Object.assign(world.ensureMobile(serial),{serial,body,hue:0x841c,name:id,equipment:new Map()});
        for (const [layer,itemId,hue] of equipment) {
          world.equipOnMobile(actor,layer,{serial:0x41000000+i*32+layer,itemId,hue});
        }
        const doll = new PaperdollGump(serial,{x:60,y:60,renderer:gc.app.renderer});
        gc.ui.addChild(doll.node);
        dolls.set(id,doll);
      }
      function state(id) {
        const doll = dolls.get(id);
        const layers = [[0,doll._body],...doll._slots].sort((a,b) => doll.node.getChildIndex(a[1].node)-doll.node.getChildIndex(b[1].node));
        return {fit:doll._originalPaperdollFit?.file ?? null,registration:doll._originalPaperdollFit?.registration ?? null,
          layers:layers.map(([layer,pic]) => ({layer,gump:pic.gumpId,file:pic._tex?._uoGfxV2File ?? null,
            density:pic._tex?.source?.resolution,origin:[pic.x,pic.y],size:[pic._sprite?.width,pic._sprite?.height],
            ready:Boolean(pic._tex && pic.node.visible), dyeMode:pic._tex?._uoDyeMode ?? null}))};
      }
      function panel(id,layer = null) {
        const doll = dolls.get(id);
        const parts = [[0,doll._body],...doll._slots];
        const visible = new Set(parts.filter(([number]) => layer === null || layer === number).map(([,pic]) => pic.node));
        const previous = doll.node.children.map(child => [child,child.visible]);
        try {
          for (const [child,wasVisible] of previous) child.visible = wasVisible && visible.has(child);
          const frame = {copyTo(target) {return target.set(8,19,260,237);}};
          return gc.app.renderer.extract.canvas({target:doll.node,frame,resolution:4}).toDataURL();
        } finally {
          for (const [child,wasVisible] of previous) child.visible = wasVisible;
        }
      }
      async function presets(body,keys) {
        const output = [];
        for (const key of keys) {
          const equipment = key.split('-').map(Number).map(itemId => ({itemId,layer:assets.tiledata.statics[itemId].layer}));
          const canvas = await renderPaperdollPortrait(gc.app.renderer,{body,equipment},undefined,{crop:false});
          if (!canvas) throw new Error(`Human preset ${body}/${key} is missing`);
          output.push({key,image:canvas.toDataURL()});
        }
        return output;
      }
      globalThis.humanDollQa = {ids:[...dolls.keys()],state,panel,presets,
        absentFemaleSword:!assets.gumpAtlas.tiles[60618]};
    },{descriptors:bank.descriptors,cases,profile});
    await page.waitForFunction(profile => globalThis.humanDollQa.ids.every(id => {
      const state = globalThis.humanDollQa.state(id);
      return state.registration === (profile === 'originals' ? 'front' : null) && state.layers.every(row => row.ready);
    }),profile,{timeout:45_000}).catch(async cause => {
      const states = await page.evaluate(() => globalThis.humanDollQa.ids.map(id => [id,globalThis.humanDollQa.state(id)]));
      throw new Error(`${profile} captures unavailable: ${JSON.stringify(states)}`,{cause});
    });
    const directory = resolve(output,name);
    await mkdir(directory,{recursive:true});
    const result = [];
    for (const fixture of cases) {
      const frame = await page.evaluate(id => globalThis.humanDollQa.state(id),fixture.id);
      if (profile === 'originals') assert.equal(frame.fit,bank.descriptors[fixture.body].file);
      else assert.equal(frame.fit,null);
      const files = [];
      for (const layer of [null,...frame.layers.map(entry => entry.layer)]) {
        const image = await page.evaluate(({id,layer}) => globalThis.humanDollQa.panel(id,layer),{id:fixture.id,layer});
        const bytes = decode(image);
        const filename = `${fixture.id}${layer === null ? '' : `-layer-${layer}`}.png`;
        await writeFile(resolve(directory,filename),bytes);
        files.push({layer,file:filename,sha256:sha(bytes)});
      }
      result.push({...fixture,...frame,files});
    }
    const presets = [];
    if (renderPresets) {
      for (const body of bodies) {
        const keys = Object.keys(live.wearableOutfits[body]);
        const images = await page.evaluate(({body,keys}) => globalThis.humanDollQa.presets(body,keys),{body,keys});
        for (const {key,image} of images) {
          const file = `${body}-preset-${key}.png`;
          const bytes = decode(image);
          await writeFile(resolve(directory,file),bytes);
          presets.push({body,key,file,sha256:sha(bytes)});
        }
      }
    }
    if (profile === 'classic') {
      assert.deepEqual(fitRequests,[],'Classic requested an Originals fit');
      assert.equal(await page.evaluate(() => globalThis.humanDollQa.absentFemaleSword),true);
    }
    assert.deepEqual(errors,[]);
    return {directory:name,cases:result,presets,fitRequests};
  } finally {
    await page.close();
  }
}

function decode(dataUrl) {
  const png = Buffer.from(dataUrl.split(',')[1],'base64');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1040,948],'All views must share the exact 4× panel');
  return png;
}

const alphaRaster = (captures,file) => sharp(resolve(output,captures.directory,file)).ensureAlpha().extractChannel(3).raw().toBuffer();

async function dyeDifferences(captures) {
  const results = [];
  for (const neutral of captures.cases.filter(frame => frame.dye === 'neutral')) {
    const dyed = captures.cases.find(frame => frame.body === neutral.body && frame.variant === neutral.variant && frame.dye === 'dyed');
    assert.deepEqual(dyed.layers,neutral.layers);
    const changedLayers = dyed.equipment.filter(([, , hue]) => hue).map(([layer]) => layer);
    if (!changedLayers.length) continue;
    for (const [i,before] of neutral.files.entries()) {
      if (before.layer !== null && !changedLayers.includes(before.layer)) continue;
      const raster = file => sharp(resolve(output,captures.directory,file)).ensureAlpha().raw().toBuffer();
      const [a,b] = await Promise.all([raster(before.file),raster(dyed.files[i].file)]);
      let alpha = 0, rgb = 0;
      for (let p = 0; p < a.length; p += 4) {
        if (a[p+3] !== b[p+3]) alpha++;
        if (a[p] !== b[p] || a[p+1] !== b[p+1] || a[p+2] !== b[p+2]) rgb++;
      }
      assert.equal(alpha,0,`${neutral.id}/${before.layer} hue changed alpha`);
      assert.ok(rgb > 0,`${neutral.id}/${before.layer} hue did not tint worn paint`);
      results.push({id:neutral.id,layer:before.layer,alpha,rgb});
    }
  }
  return results;
}

async function garmentContacts(captures) {
  return Promise.all(bodies.map(async body => {
    const layered = captures.cases.find(frame => frame.body === body && frame.variant === 'combined' && frame.dye === 'neutral');
    const witness = captures.cases.find(frame => frame.body === body && frame.variant === 'native-witness' && frame.dye === 'neutral');
    const raster = (caseResult,layer) => alphaRaster(captures,caseResult.files.find(file => file.layer === layer).file);
    const [skin,shirt,mail,pants,witnessMail] = await Promise.all([
      raster(layered,0),raster(layered,5),raster(layered,13),raster(witness,4),raster(witness,13),
    ]);
    const {x,y} = throat[body];
    const throatBox = [x-3,y-1,x+3,y+1];
    function inspect(box, callback) {
      const [left,top,right,bottom] = box.map(value => Math.round(4*value));
      for (let py = top; py < bottom; py++) {
        for (let px = left; px < right; px++) callback(py*1040+px);
      }
    }
    function opening(box) {
      const counts = {box,opaqueSkin:0,shirtOpening:0,mailOpening:0,layeredOpening:0,opaqueObstruction:0};
      inspect(box,i => {
        if (skin[i] < 128) return;
        const clothingOpacity = shirt[i]+mail[i]*(1-shirt[i]/255);
        counts.opaqueSkin++;
        if (shirt[i] <= 16) counts.shirtOpening++;
        if (mail[i] <= 16) counts.mailOpening++;
        if (clothingOpacity <= 16) counts.layeredOpening++;
        if (clothingOpacity >= 128) counts.opaqueObstruction++;
      });
      return counts;
    }
    const exposure = box => {
      let total = 0;
      inspect(box,i => { if (shirt[i] >= 128 && mail[i] < 128) total++; });
      return total;
    };
    const outerCuff = [exposure([0,75,79,121]), exposure([105.25,75,260,121])];
    const shoulderJoints = ['leftShoulder','rightShoulder'].map(name => {
      const [x,y] = joints.wearers[body].joints[joints.order.indexOf(name)];
      const box = [x-2,y-2,x+2,y+2];
      const counts = {box,opaqueSkin:0,exposedUnderShirt:0,exposedUnderMail:0};
      inspect(box,i => {
        if (skin[i] < 128) return;
        counts.opaqueSkin++;
        if (shirt[i] < 128) counts.exposedUnderShirt++;
        if (mail[i] < 128) counts.exposedUnderMail++;
      });
      return counts;
    });
    function waistFit(alpha,start,end,left=0,right=260) {
      const visible = [0,0];
      inspect([left,start,right,end],i => {
        if (alpha[i] >= 128 && witnessMail[i] < 128) {
          const side = i%1040 < 4*x ? 0 : 1;
          visible[side]++;
        }
      });
      return visible;
    }
    const trousers = {belt:waistFit(pants,117,128),aboveHem:waistFit(pants,128,153),
      hemTransition:waistFit(pants,153,160),belowHem:waistFit(pants,160,164),
      bodyBreechesAboveHem:waistFit(skin,132,153,63,120)};
    return {body,throat:opening(throatBox),axis:opening([x-1,y-1,x+1,y+1]),throatSurvey:opening(throatSurvey[body]),outerCuff,
      shoulderJoints,trousers,
      shoulders:shoulderSurvey.map(exposure),cuffs:cuffSurvey.map(exposure),waist:exposure([69,117,115,135]),
      visibleOuterShirt:outerCuff[0]+outerCuff[1]};
  }));
}

function verifyContacts(contacts) {
  for (const {body,throat,axis,throatSurvey:survey,visibleOuterShirt,shoulders,cuffs,waist,shoulderJoints,trousers} of contacts) {
    assert.equal(throat.opaqueSkin,192,`${body}: front of throat is not continuous`);
    assert.equal(throat.opaqueObstruction,0,`${body}: clothing covers the front of the throat`);
    assert.ok(throat.layeredOpening >= .94*throat.opaqueSkin,`${body}: too much clothing reaches across the throat`);
    assert.equal(axis.opaqueSkin,64,`${body}: throat axis is not continuous`);
    assert.equal(axis.layeredOpening,axis.opaqueSkin,`${body}: throat axis is not clear`);
    assert.ok(survey.shirtOpening >= survey.opaqueSkin*.94,`${body}: shirt opening is too small`);
    assert.ok(survey.mailOpening >= survey.opaqueSkin*(body === 400 ? .94 : .8),`${body}: chainmail opening is too small`);
    assert.equal(visibleOuterShirt,0,`${body}: shirt protrudes at the shoulder or cuff under the mail`);
    assert.deepEqual([...shoulders,...cuffs],[0,0,0,0]);
    for (const fit of shoulderJoints) {
      assert.deepEqual([fit.opaqueSkin,fit.exposedUnderShirt,fit.exposedUnderMail],[256,0,0],`${body}: shoulder joint is exposed`);
    }
    assert.equal(waist,0,`${body}: shirt protrudes at the chainmail waist`);
    assert.deepEqual(trousers.belt,[0,0],`${body}: trousers protrude at the chainmail belt`);
    assert.deepEqual(trousers.aboveHem,[0,0],`${body}: trousers protrude outside the mail skirt above the hem`);
    assert.deepEqual(trousers.bodyBreechesAboveHem,[0,0],`${body}: the bare body plate protrudes above the mail hem`);
    assert.ok(trousers.belowHem.every(count => count > 0),`${body}: trousers no longer emerge under both sides of the hem`);
  }
}

async function verifyBodyBases(before,after) {
  const results = [];
  for (const body of bodies) {
    const first = before.cases.find(frame => frame.body === body);
    const next = after.cases.find(frame => frame.body === body);
    const boot = result => result.cases.find(frame => frame.body === body && frame.variant === 'native-witness'
      && frame.dye === 'neutral').files.find(part => part.layer === 3);
    const base = next.layers[0];
    assert.equal(base.layer,0);
    assert.equal(base.file,first.layers[0].file,`The ${body} body plate changed`);
    const capture = next.files.find(part => part.layer === 0);
    assert.equal(capture.sha256,first.files.find(part => part.layer === 0).sha256,`The ${body} render of the bare body changed`);
    if (!heldBoots) assert.equal(boot(before).sha256,boot(after).sha256,`The ${body} boot plane changed in the waist correction`);
    for (const frame of after.cases.filter(frame => frame.body === body)) {
      assert.equal(frame.files.find(part => part.layer === 0).sha256,capture.sha256,
        `Equipping ${frame.id} changed its body plane`);
    }
    const mask = await alphaRaster(after,capture.file);
    const last = mask.findLastIndex(alpha => alpha >= 128);
    assert.ok(last >= 0,`The ${body} base must be visible`);
    const bytes = await readFile(resources.get(base.file)?.[0] ?? resolve(publicRoot,`.${base.file}`));
    results.push({body,file:base.file,artSha256:sha(bytes),renderSha256:capture.sha256,bootSha256:boot(after).sha256,
      soleY:(Math.floor(last/1040)+1)/4});
  }
  assert.equal(results[0].soleY,results[1].soleY,'The bare feet must share one row in the fixed paperdoll panel');
  assert.notEqual(results[0].artSha256,results[1].artSha256,'Both figures must have their own painted base');
  return results;
}

async function verifyCandidate(frames) {
  const signedTextures = [];
  const watchedLayers = heldBoots ? [1,3] : [5,13];
  const watchedVariant = heldBoots ? 'native-witness' : 'combined';
  for (const body of bodies) {
    const fit = candidate.manifests.get(body);
    for (const frame of frames.cases.filter(frame => frame.body === body)) {
      for (const row of frame.layers) {
        assert.deepEqual(row.origin,[8,19]);
        assert.deepEqual(row.size,[260,237]);
        assert.equal(row.density,4);
        if (row.layer in expectedRoutes[body]) assert.equal(row.gump,expectedRoutes[body][row.layer]);
        const rawItem = frame.equipment.find(([layer]) => layer === row.layer)?.[1];
        assert.equal(row.file,fit.paperdolls[fit.itemOverrides?.[rawItem]?.gumpId ?? row.gump].file);
      }
      if (frame.variant === 'combined') assert.deepEqual(frame.layers.map(row => row.layer),[0,5,13]);
      if (frame.variant === 'boots-over-pants') assert.deepEqual(frame.layers.map(row => row.layer),[0,4,3]);
    }
    const watched = frames.cases.find(frame => frame.body === body && frame.variant === watchedVariant && frame.dye === 'neutral');
    for (const {layer,gump,file} of watched.layers.filter(row => watchedLayers.includes(row.layer))) {
      const stored = resources.get(file)?.[0] ?? resolve(publicRoot,`.${file}`);
      const bytes = await readFile(stored);
      const digest = sha(bytes);
      const embedded = /(?:\/|-)([a-f0-9]{16,64})\.png$/.exec(file)?.[1];
      assert.ok(embedded && digest.startsWith(embedded),`Unsigned ${body}/${gump} art`);
      const raw = await sharp(bytes).ensureAlpha().raw().toBuffer();
      const alpha = Buffer.alloc(raw.length/4);
      for (let i=0; i<alpha.length; i++) alpha[i] = raw[i*4+3];
      signedTextures.push({body,layer,gump,file,sha256:digest,pixelsSha256:sha(raw),silhouetteSha256:sha(alpha)});
    }
  }
  for (const layer of watchedLayers) {
    const [male,female] = signedTextures.filter(row => row.layer === layer);
    assert.notEqual(male.file,female.file);
    assert.notEqual(male.pixelsSha256,female.pixelsSha256);
    assert.notEqual(male.silhouetteSha256,female.silhouetteSha256);
  }
  return signedTextures;
}

await server.listen();
let browser;
try {
  browser = await chromium.launch({channel:'msedge'});
  const before = await capture(browser,'originals-before',baseline,'originals',true);
  const after = await capture(browser,'originals-after',candidate,'originals',true);
  const classicBefore = await capture(browser,'classic-before',baseline,'classic',false);
  const classicAfter = await capture(browser,'classic-after',candidate,'classic',false);
  const classic = [];
  for (const [i,old] of classicBefore.cases.entries()) {
    const next = classicAfter.cases[i];
    assert.deepEqual(next,old,`Classic pixels or routing changed in ${old.id}`);
    assert.ok(next.layers.every(row => row.file === null),'Classic drew an authored Originals plate');
    if (old.variant === 'native-witness') {
      assert.deepEqual(old.layers.map(row => row.layer),expectedNativeOrder);
      assert.equal(old.layers.at(-1).gump,50618,'Female sword must still fall back to the available native gump');
    }
    classic.push({id:old.id,files:old.files.length});
  }
  const signedTextures = await verifyCandidate(after);
  const bases = await verifyBodyBases(before,after);
  const dye = await dyeDifferences(after);
  const contacts = heldBoots ? null : {before:await garmentContacts(before),after:await garmentContacts(after)};
  const changedPresets = after.presets.filter((row,i) => row.sha256 !== before.presets[i].sha256)
    .map(({body,key}) => ({body,key}));
  const report = {mode:heldBoots ? 'held-boots' : 'tailoring',panel:{origin:[8,19],size:[260,237],density:4},before,after,classicBefore,classicAfter,classic,
    bases,signedTextures,dye,contacts,changedPresets};
  await writeFile(resolve(output,'human-fit-review.json'),JSON.stringify(report,null,2)+'\n');
  if (contacts) verifyContacts(contacts.after);
  console.log(JSON.stringify({profiles:4,classicTiles:classic.reduce((total,row) => total+row.files,0),
    originalsCases:after.cases.length,presets:after.presets.length,separateSignedTextures:signedTextures.length,dyePairs:dye.length}));
} finally {
  await browser?.close();
  await server.close();
}
