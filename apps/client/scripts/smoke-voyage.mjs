import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { chromium } from 'playwright';
import registerWatch from '../../scripts/src/commands/system/vesper.js';
import { displayGumpPacked } from '../../server/src/net/gump-packed.js';
import { readGumpResponse } from '../../../packages/protocol/src/packets/gumps.js';

function watchFixture() {
  let command, spec, callback;
  const world = {};
  const state = {mobile:{serial:120,map:1,x:2895,y:676,hp:100,isPlayer:true},sendSystemMessage(){}};
  state.mobile.client = state;
  world.mobiles = new Map([[state.mobile.serial,state.mobile]]);
  registerWatch({world, commands:{register:entry=>{command=entry;}},
    gumps:{send:(_state,layout,fn)=>{spec=layout;callback=fn;}}});
  command.run({state});
  return {
    wire:[...displayGumpPacked({...spec,serial:120,x:220,y:110})],
    apply(bytes) {
      const response = readGumpResponse(Uint8Array.from(bytes));
      assert.equal(response.buttonId,100);
      assert.equal(response.gumpId,spec.gumpId);
      callback(response);
      assert.equal(world._vesper.phase,'search');
    },
  };
}

const root = fileURLToPath(new URL('../',import.meta.url));
const dir = root + '.screenshots/voyage/';
await mkdir(dir,{recursive:true});
const fixture = `
import { Application,Container } from 'pixi.js';
import { VoyageService } from '/src/ui/voyage-service.js';
import { decorateChronicle } from '/src/ui/chronicle-frame.js';
import { decodeCompressedGump } from '/src/net/incoming.js';
import { buildGumpResponse } from '/src/net/outgoing.js';
import { TopBarGump } from '/src/ui/gumps/top-bar-gump.js';
import { UIManager } from '/src/ui/ui-manager.js';
import { uiManagerInstance } from '/src/ui/ui-manager-singleton.js';
import { parseGumpLayout } from '/src/ui/gump-layout.js';
import { assets } from '/src/assets/asset-manager.js';
import { world } from '/src/world/world.js';
import { bus } from '/src/core/event-bus.js';
import { net } from '/src/net/net-client.js';
import { camera } from '/src/renderer/camera.js';
import { dragDrop } from '/src/managers/drag-drop.js';
import { audio } from '/src/managers/audio-manager.js';
import { TerrainAtmosphere } from '/src/renderer/terrain-atmosphere.js';
const app = new Application();
await app.init({width:innerWidth,height:innerHeight,background:0x111f2a,autoStart:false});
document.body.append(app.canvas);
camera.setViewport(innerWidth,innerHeight);
world.player = {x:2895, y:676, map:1,z:0};
const overlay = app.stage.addChild(new Container());
const fx = new TerrainAtmosphere(overlay,(x,y)=>({x,y}));
fx.tick(1000,0);
const stage = app.stage.addChild(new Container());
const ui = new UIManager(stage);
uiManagerInstance.set(ui);
const pack = {type:'container',containerSerial:77,listedItems:()=>[{serial:12,itemId:3,hue:0,name:'Jade compass'}]};
const service = new VoyageService({ui:stage,app},ui, point=>globalThis.located=point);
service.remember(pack);
const sent=[];
net.send = p => sent.push(p);
const bar=ui.addGump(new TopBarGump(8,8));
ui.addGump(parseGumpLayout({layout:'{ page 1 }{ text 20 60 0 0 }{ page 2 }{ text 20 20 0 1 }',
 textLines:['Lighthouse keeper','Other page'],serverSerial:11,gumpSerial:22,x:55,y:80}));
app.render();
globalThis.state={bar,app,service,ui,net,dragDrop,sent,bus,audio,fx,world};
globalThis.watch=async wire=>{
  const atlas=await fetch('/assets/gump-atlas.json');
  if(atlas.ok) assets.gumpAtlas=await atlas.json();
  const info=await decodeCompressedGump(new Uint8Array(wire));
  const g=ui.addGump(parseGumpLayout(info));
  const old=ui.serverGumpResponder;
  ui.serverGumpResponder=payload=>globalThis.reply=[...buildGumpResponse(payload)];
  decorateChronicle(g,info);
  if (assets.gumpAtlas) await Promise.all([4005,4007,5054].map(id=>assets.gumpTexture(id)));
  if(g.node.children.length!==g.children.length+1) throw Error('Missing chronicle frame');
  globalThis.finish=()=>{
    g.children.find(c=>c.buttonId===100).onClick(0);
    ui.serverGumpResponder=old;
    ui.removeGump(g);
    app.render();
    return globalThis.reply;
  };
};
`;
const bundles = await build({root,configFile:false,publicDir:false,logLevel:'error',build:{
  write:false,minify:false,target:'es2022',rolldownOptions:{ input:'virtual:folio',output:{entryFileNames:'folio.js'} },
},plugins:[{name:'folio',resolveId(id){if(id==='virtual:folio') return '\0folio';},
  load(id){if(id==='\0folio') return fixture;}}]});
const files = new Map([bundles].flat().flatMap(b=>b.output).map(f=>['/'+f.fileName,f.code??f.source]));
const requests = [];
const http = createServer(async (req,res)=>{
  const path = new URL(req.url,'http://127.0.0.1').pathname;
  requests.push(path);
  if (/^\/assets\/gump-atlas(?:\.json|-\d{3}\.(?:png|ktx2))$/.test(path) ||
      /^\/assets\/ktx\/libktx\.(?:js|wasm)$/.test(path)) {
    const data = await readFile(root+'public'+path).catch(()=>null);
    if(!data) return res.writeHead(404).end();
    const format = path.endsWith('.json') ? 'application/json' : path.endsWith('.js') ? 'text/javascript'
      : path.endsWith('.wasm') ? 'application/wasm' : path.endsWith('.png') ? 'image/png' : 'application/octet-stream';
    return res.writeHead(200,{'content-type':format}).end(data);
  }
  const type = path.endsWith('.css')?'text/css':path.endsWith('.webp')?'image/webp':path.endsWith('.mp3')?'audio/mpeg':'text/javascript';
  if(path==='/') return res.writeHead(200,{'content-type':'text/html;charset=utf-8'}).end(
    '<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><script type=module src="/folio.js"></script>');
  const data = files.get(path) ?? (/^\/custom\/(?:ui|music)\/[a-z-]+\.(?:webp|mp3)$/.test(path)?
    await readFile(root+'public'+path).catch(()=>null):null);
  if(!data) return res.writeHead(404).end();
  res.writeHead(200,{'content-type':type}).end(data);
});
await new Promise(ok=>http.listen(0,'127.0.0.1',ok));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:1280,height:840}});
  const errors = [];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.setDefaultTimeout(30000);
  await page.goto('http://127.0.0.1:'+http.address().port,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!globalThis.state);
  const behind = await page.evaluate(()=>{
    const b=globalThis.state.bar._btns.find(b=>b.kind==='logout');
    const area=b.node.getBounds();
    globalThis.logoutClicks=0;
    b.onClick=()=>globalThis.logoutClicks++;
    const dialog=document.createElement('dialog');
    dialog.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;border:0;padding:0;margin:0';
    dialog.innerHTML='<svg width="100%" height="100%"><rect width="100%" height="100%"/></svg>';
    document.body.append(dialog);dialog.showModal();
    return {x:area.x+area.width/2,y:area.y+area.height/2};
  });
  await page.mouse.click(behind.x,behind.y);
  assert.equal(await page.evaluate(()=>globalThis.logoutClicks),0,'clicking a dialog must not trigger Logout');
  await page.evaluate(()=>document.querySelector('dialog').remove());
  await page.mouse.click(behind.x,behind.y);
  assert.equal(await page.evaluate(()=>globalThis.logoutClicks),1,'the exposed toolbar must remain active');
  const click = name=>page.getByRole('button',{name,exact:true}).click();
  const show = ()=>page.evaluate(()=>globalThis.state.bar._btns.find(b=>b.kind==='folio').onClick(0));
  await show();
  await page.getByPlaceholder('A name, a landmark or a memory…').fill('Shelter on the eastern pier');
  await click('Pin with picture');
  await page.locator('article img').waitFor();
  await page.screenshot({path:dir+'travels.png'});
  await click('Show on map');
  assert.equal(await page.evaluate(()=>globalThis.located.x),2895);
  await show();
  await click('Pack');
  await page.getByText('LAST SEEN',{exact:false}).waitFor();
  await click('☆ Protect');
  page.once('dialog', d=>d.dismiss());
  assert.equal(await page.evaluate(()=>globalThis.state.dragDrop.tryLift({serial:12,itemId:3})),false);
  await click('Reader');
  await page.getByText('Lighthouse keeper',{exact:true}).waitFor();
  assert.equal(await page.locator('.vf-reader').getByText('Other page').count(),0);
  await click('A+');
  await click('Appearance');
  await click('Arcane');
  await page.screenshot({path:dir+'themes.png'});
  await click('Studio');
  await click('I Night watch');
  await page.waitForFunction(()=>globalThis.state.audio._musicEl?.currentTime>0);
  await click('Stop score');
  if (await page.evaluate(()=>globalThis.state.service.media.canReplay)) {
    await click('Enable instant replay');
    await page.evaluate(()=>globalThis.state.app.start());
    await page.waitForFunction(()=>globalThis.state.service.media.replay?.snapshot()?.size>200);
    // Include a second keyframe so playback crosses a WebM cluster boundary.
    await page.waitForTimeout(1400);
    const movie = await page.evaluate(async()=>{
      const {service,app}=globalThis.state;
      const url=URL.createObjectURL(service.media.replay.snapshot());
      const video=document.createElement('video');
      try {
        video.muted=true;
        video.src=url;
        await video.play();
        await new Promise((ok,fail)=>{
          video.onended=ok;
          video.onerror=()=>fail(new Error(video.error?.message||'Cannot decode replay'));
        });
        return [video.videoWidth,video.videoHeight,video.duration];
      } finally {video.pause(); URL.revokeObjectURL(url); app.stop();}
    });
    assert.ok(movie[0]>0 && movie[0]<=1280 && movie[1]>0 && movie[1]<=720 && movie[2]>1 && movie[2]<=30.1);
    console.log('Replay decoded',movie);
    await click('Turn replay off');
    assert.equal(await page.evaluate(()=>globalThis.state.service.media.replay),null);
  }
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    const {service,net}=globalThis.state;
    const event={gumpSerial:0x56455350,textLines:['The Last Lighthouse of Vesper','Safe passage']};
    service.story(event);
    if(service.card) throw new Error('Unnegotiated story card');
    net.nodeUONegotiated=true;
    service.story(event);
  });
  await page.getByText('Safe passage',{exact:true}).waitFor();
  await page.waitForFunction(()=>globalThis.state.audio._musicEl?.currentTime>0);
  await page.screenshot({path:dir+'daybreak.png'});
  await click('Skip cinematic');
  const watch = watchFixture();
  await page.evaluate(wire=>globalThis.watch(wire),watch.wire);
  await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('vesper-night.webp')));
  await page.evaluate(()=>globalThis.state.app.render());
  await page.screenshot({path:dir+'watch.png'});
  watch.apply(await page.evaluate(()=>globalThis.finish()));
  await page.evaluate(()=>{
    globalThis.state.world.commandCatalogue = {commands:['council','vesper','commission','relics','garden','house','mentor','ports'].map(name=>({name}))};
  });
  await show();
  await click('Shard');
  await page.getByText('Chamber of the Seven Ports').waitFor();
  await page.evaluate(async () => {
    const image = new Image();
    image.src='/custom/ui/seven-ports.webp';
    await image.decode();
  });
  await page.screenshot({path:dir+'adventures.png'});
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:660});
  await show();
  await click('Travels');
  await page.locator('article img').waitFor();
  assert.equal(await page.evaluate(()=>document.querySelector('.vf-book section').scrollWidth<=document.querySelector('.vf-book section').clientWidth),true);
  await page.screenshot({path:dir+'compact.png'});
  assert.equal(await page.evaluate(()=>globalThis.state.sent.length),0);
  await click('Shard');
  await page.getByText('Chamber of the Seven Ports').click();
  assert.deepEqual(await page.evaluate(()=>{const s=globalThis.state;s.service.destroy();s.fx.destroy();return s.sent.map(p=>p[0]);}),[0xad]);
  assert.deepEqual(errors,[]);
  assert.ok(requests.includes('/custom/ui/vesper-dawn.webp'));
  console.log('Folio browser smoke passed. Screenshots in '+dir);
} catch (error) {
  console.error(error);
  throw error;
} finally { await browser?.close(); http.closeAllConnections(); http.close(); }
