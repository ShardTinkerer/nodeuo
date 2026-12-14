// Run real Pixi controls through production minification without building
// dist or touching the live catalogue. All HTTP responses are in-memory.
/* global studio */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, loadConfigFromFile } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = `
import { Container } from 'pixi.js';
import { assets } from '/src/assets/asset-manager.js';
import { UIManager } from '/src/ui/ui-manager.js';
import { parseGumpLayout } from '/src/ui/gump-layout.js';
import { clientGumpDefinitions, controlByLayoutId } from '/src/managers/client-gump-definitions.js';
import { HouseACLGump } from '/src/ui/gumps/house-acl-gump.js';
const ui = new UIManager(new Container());
assets.gumpTexture = async () => null;
const commands = [];
await clientGumpDefinitions.load();
const house = ui.addGump(new HouseACLGump({
  net: { sendCommand: command => commands.push(command) },
  payload: '1|PrivateOwner|0|0|PrivateFriend|||owner|PrivateHouse',
}));
const shard = ui.addGump(parseGumpLayout({ serverSerial:0, gumpSerial:2, x:31,y:18,
  layout:'{ text 8 9 0 0 }', textLines:['PrivateShard'] }));
const field = id => controlByLayoutId(house,id);
field('house-name-input').setValue('PrivateInput');
globalThis.studio = {ui, house, shard, field, commands};
`;
const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' }, root + '/vite.config.js');
const entry = '/studio-test.js';
config.build.rolldownOptions.input = entry;
const { output } = await build({
  ...config, root, configFile: false, publicDir: false, logLevel: 'error',
  build: { ...config.build, write: false, sourcemap: false },
  plugins: [{ name: 'studio-test', resolveId(id) { if (id === entry) return id; },
    load(id) { if (id === entry) return fixture; } }],
});
const files = new Map(output.filter(chunk => chunk.type === 'chunk').map(chunk => ['/' + chunk.fileName,chunk.code]));
const main = output.find(chunk => chunk.isEntry).fileName;
const base = { definitionId:'client:house-aclgump', scope:'client', className:'HouseACLGump' };
const fakeShard = { definitionId:'client:fake', className:'Gump', type:'generic', frame:{enabled:true,x:400} };
let catalogue = [base, fakeShard];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType:'text/html', body:'<body><script type="module" src="/' + main + '"></script></body>' });
    if (path === '/client-gumps.json') return route.fulfill({ json:catalogue });
    return files.has(path) ? route.fulfill({contentType:'text/javascript',body:files.get(path)}) : route.fulfill({status:404});
  });
  const url = 'http://127.0.0.1:5480/';
  await page.goto(url);
  await page.waitForFunction(() => !!globalThis.studio, null, {timeout:5000});
  assert.equal(await page.locator('#uo-gump-studio').count(),0);
  await page.goto(url + '?gumpStudio=1');
  await page.click('#uo-gump-studio summary');
  const [download] = await Promise.all([page.waitForEvent('download'),page.click('#uo-gump-export')]);
  assert.equal(download.suggestedFilename(), 'client-gump-snapshot.json');
  const json = await readFile(await download.path(), 'utf8');
  assert.doesNotMatch(json,/Private/);
  const snapshots = JSON.parse(json);
  assert.equal(snapshots.length,1);
  assert.equal(snapshots[0].className,'HouseACLGump');
  const title = snapshots[0].controls.find(c => c.controlId === 'window-title');
  assert.equal(title.className, 'Label');
  const button = snapshots[0].controls.find(c => c.controlId === 'lockdown-button');
  assert.equal(button.className, 'Button');
  const reload = async () => {
    await page.click('#uo-gump-reload');
    await page.waitForFunction(() => !document.querySelector('#uo-gump-reload').disabled);
  };
  catalogue = [{ ...base, frame:{enabled:true,x:88,y:null,width:790}, behavior:{enabled:true,canMove:false},
    controlOverrides:[
      {controlId:'window-title',text:'Renamed',x:44,fontSize:23,fontWeight:700,hue:0xabcdef},
      {className:'Button',classIndex:button.classIndex,x:57,text:'Moved',action:'ignored'},
      {path:'0',opacity:.67},
    ] }, fakeShard];
  await reload();
  assert.deepEqual(await page.evaluate(() => {
    const { house, shard, field, commands } = studio;
    const t = field('window-title'), b = field('lockdown-button');
    b.onClick();
    return [house.x,house.y,house.width,house.canMove,t.x,t._cachedText,t._fontSize,t._fontWeight,t._hue,
      b.x,b._captionText,commands,shard.x,field('house-name-input').value,field('window-background').node.alpha];
  }),[88,54,790,false,44,'Renamed',23,700,0xabcdef,57,'Moved',['house lock'],31,'PrivateInput',.67]);
  catalogue = [base, fakeShard];
  await reload();
  assert.deepEqual(await page.evaluate(() => {
    const {house,field} = studio, t = field('window-title');
    return [house.x,house.width,house.canMove,t.x,t._cachedText,t._fontSize,field('lockdown-button').x];
  }), [120,720,true,title.x,'House Management',title.fontSize,button.x]);
  // A published window can already contain bundled visual settings.
  // Pause only the user's edits, keeping the catalogue and this instance.
  const bundled = { ...base, controlOverrides:[{controlId:'window-title',text:'Guild House',x:22}] };
  const changes = { frame:{enabled:true,width:801}, controlOverrides:[{controlId:'window-title',text:'My House',x:32}] };
  for (const enabled of [true,false,true,false]) {
    catalogue = [{...bundled, override:{enabled,changes}},fakeShard];
    await reload();
    assert.deepEqual(await page.evaluate(() => {
      const t = studio.field('window-title');
      return [t._cachedText,t.x,studio.house.width,studio.shard.x,studio.field('house-name-input').value];
    }),enabled ? ['My House',32,801,31,'PrivateInput'] : ['Guild House',22,720,31,'PrivateInput']);
  }
  await page.evaluate(() => studio.ui.destroy());
  assert.equal(await page.locator('#uo-gump-studio').count(),0);
  assert.deepEqual(errors,[]);
  console.log('[smoke:client-gump-studio] ok: production selectors, export, privacy, reload, reset, actions and shard isolation');
} finally { await browser.close(); }
