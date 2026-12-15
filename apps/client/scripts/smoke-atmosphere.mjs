// No connection or account. Run under apps/client after extracting assets.
// Assemble a real pier scene from the same standard packets an emulator sends.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { closeGump, displayGump, weather, worldItemSA } from '@uo/protocol';
import { develop, landscape, portrait } from '../../scripts/src/commands/system/_silverglass.js';
import { activities } from '../src/ui/shard-activities.js';

const client=resolve(import.meta.dirname,'..');
const out=resolve(client,'../../artifacts/atmosphere');
const mode=process.argv.includes('--originals') ? 'originals' : 'classic';
await mkdir(out,{recursive:true});
const server=await createServer({root:client, server:{host:'127.0.0.1', port:0,watch:null,hmr:false}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
  const page=await browser.newPage({viewport:{width:1060,height:750}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{ if(m.text().includes('[audio] Environmental')) errors.push(m.text()); });
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?runtimeAudit=1&graphicsVersion='+mode,{waitUntil:'commit'});
  await page.waitForFunction(()=>globalThis.__uo?.gc?.scene!=null,null,{timeout:60000});
  await page.evaluate(()=>import('/src/managers/audio-manager.js').then(()=>true));
  await page.mouse.click(10,10);
  const clip=await page.evaluate(async packets=>{
    const {gc,net,world}=globalThis.__uo;
    const {assets}=await import('/src/assets/asset-manager.js');
    const {profile}=await import('/src/managers/profile-manager.js');
    const {clientPerformanceGovernor}=await import('/src/shared/runtime-governor.js');
    // Keep this test deterministic even on a CI machine with software WebGL.
    Object.defineProperty(clientPerformanceGovernor,'level',{get:()=> 'nominal',set:()=>{},configurable:true});
    net.send=()=>{};
    await assets.init();
    world.mapId=0;
    const p=world.player=Object.assign(world.ensureMobile(1),{name:'Orin',body:400,isPlayer:true,
      x:1453,y:1768,z:-3,map:0,direction:3,notoriety:1});
    world.equipOnMobile(p,20,{serial:0x40000002,itemId:0x1515,hue:0x15});
    Object.assign(world.ensureMobile(2),{name:'Bryn',body:401,x:1451,y:1768,z:-3,direction:3,map:0,notoriety:1});
    const {GameScene}=await gc.scene._prepareWorld();
    await gc.setScene(new GameScene(gc));
    const {camera}=globalThis.__uo;
    profile.set('graphics.dynamicResolution',false);
    profile.set('graphics.atmosphereProfile','cinematic');
    profile.set('graphics.effectsQuality','high');
    profile.set('graphics.weatherDensity',1);
    profile.set('experimental.shadowsStatics',true);
    camera.setUserSize(920,595);
    camera.setZoom(1.48);
    gc.scene.resize(innerWidth,innerHeight);
    for(const p of packets) net._handlers.get(p[0])(Uint8Array.from(p));
    return {x:Math.round(camera.viewX+camera.viewW/2)-236,y:Math.round(camera.viewY+camera.viewH/2)-202,width:452,height:376};
  },[
    [0x4f,11],[0x5b,19,0,0],[...weather({kind:0,intensity:48,temperature:9})],
    ...[[1453,1766],[1449,1768]].map(([x,y],i)=>[...worldItemSA({serial:0x40000012+i,itemId:0xb20,x,y,z:-3})]),
  ]);
  await page.waitForFunction(()=>{
    const {scene}=globalThis.__uo.gc;
    const tiles=scene._tiles.diagnosticsSnapshot();
    return scene._mobiles.sprites.get(1)?._equipSprites.has(20) && tiles.readyChunks>0
      && !tiles.queuedChunks && !tiles.activePopulates && scene._terrainAtmosphere.pass?.reflections>0;
  },null,{timeout:45000});
  const summary=await page.evaluate(async()=>{
    const scene=globalThis.__uo.gc.scene;
    const {lightPoints}=await import('/src/renderer/light-points.js');
    const {assets}=await import('/src/assets/asset-manager.js');
    const {audio}=await import('/src/managers/audio-manager.js');
    const {terrainUnder}=await import('/src/managers/world-acoustics.js');
    const {world}=globalThis.__uo;
    const pass=scene._terrainAtmosphere.pass;
    const samples=[];
    for(let i=0;i<60;i++){
      const before=performance.now();
      pass.tick(world.player,pass.tier,true,lightPoints.visibleLights,before);
      samples.push(performance.now()-before);
    }
    const p95=samples.sort((a,b)=>a-b)[56];
    const {bus}=await import('/src/core/event-bus.js');
    bus.emit('fx:graphic',{type:3,sourceSerial:2,graphic:0x376a,lifetime:3200});
    return {mirrors:pass.reflections,shadowCount:pass.castShadows,lights:lightPoints.visibleLights.length,
      wetTiles:pass.surfaces.size,terrain:terrainUnder(world.player,assets,scene._tiles),
      rain:!!audio._score?.rain,mixer:audio.ctx?.state,p95};
  });
  console.log(mode,summary);
  assert.ok(summary.mirrors>0 && summary.mirrors<=32);
  assert.equal(summary.terrain,'wood');
  assert.ok(summary.lights>=1);
  assert.equal(summary.rain,true);
  await page.waitForFunction(()=>globalThis.__uo.gc.scene._effects.effects.some(e=>!!e._trace),null,{timeout:10000});
  await page.screenshot({path:resolve(out,mode+'-rain.png'),clip});
  await page.evaluate(async pkt=>{
    const {net}=globalThis.__uo;
    net._handlers.get(0x65)(Uint8Array.from(pkt));
    net._handlers.get(0x4f)(Uint8Array.of(0x4f,1));
  },[...weather({kind:2,intensity:52,temperature:-20})]);
  await page.waitForFunction(()=>globalThis.__uo.gc.scene._terrainAtmosphere.cover>.05);
  assert.ok(await page.evaluate(()=>globalThis.__uo.gc.scene._weather.squall>0));
  await page.screenshot({path:resolve(out,mode+'-snow.png'),clip});
  await checkPhotography(page,mode,clip);
  if (process.argv.includes('--director')) await checkDirector(page,mode,clip);
  await page.evaluate(data=>{
    const {net}=globalThis.__uo;
    net._handlers.get(0x4f)(Uint8Array.of(0x4f,15));
    net._handlers.get(data[0])(Uint8Array.from(data));
  },[...worldItemSA({serial:0x40000061,itemId:0x676,x:1450,y:1768,z:0})]);
  await page.waitForFunction(()=>globalThis.__uo.gc.scene._terrainAtmosphere.fixtures.litSegments>0,null,{timeout:5000});
  await page.screenshot({path:resolve(out,mode+'-door.png'),clip});
  await page.evaluate(data=>globalThis.__uo.net._handlers.get(data[0])(Uint8Array.from(data)),
    [...worldItemSA({serial:0x40000061,itemId:0x675,x:1451,y:1767,z:0})]);
  await page.waitForFunction(()=>!globalThis.__uo.gc.scene._terrainAtmosphere.fixtures.litSegments,null,{timeout:5000});
  await page.evaluate(async()=>{
    const {profile}=await import('/src/managers/profile-manager.js');
    profile.set('graphics.atmosphereProfile','classic');
  });
  await page.waitForFunction(()=>{
    const pass=globalThis.__uo.gc.scene._terrainAtmosphere.pass;
    return !pass.mirrors.some(m=>m.visible) && !pass.shadows.some(m=>m.visible) && !pass.rows.size;
  });
  const result=await page.evaluate(async()=>{
    const {playPhrase}=await import('/src/managers/environment-score.js');
    const sr=22050;
    const ctx=new globalThis.OfflineAudioContext(1,sr*20,sr);
    playPhrase(ctx,ctx.destination,'coast',.08);
    playPhrase(ctx,ctx.destination,'dusk',7.4);
    playPhrase(ctx,ctx.destination,'titan',14.7);
    const data=(await ctx.startRendering()).getChannelData(0);
    const peaks=[0,0,0];
    const blob=new Uint8Array(44+data.length*2), dv=new DataView(blob.buffer);
    blob.set(new TextEncoder().encode('RIFF'),0);
    blob.set(new TextEncoder().encode('WAVEfmt '),8);
    blob.set(new TextEncoder().encode('data'),36);
    for(const [offset,value] of [[4,blob.length-8],[16,16],[24,sr],[28,2*sr],[40,data.length*2]]) dv.setUint32(offset,value,true);
    for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]]) dv.setUint16(offset,value,true);
    for(let i=0;i<data.length;i++){
      const block=i<sr*7.4?0:i<sr*14.7?1:2;
      peaks[block]=Math.max(peaks[block],Math.abs(data[i]));
      dv.setInt16(44+2*i,Math.round(data[i]*32767),true);
    }
    let bytes='';
    for(let i=0;i<blob.length;i+=65536) bytes+=String.fromCharCode(...blob.subarray(i,i+65536));
    return {peaks,audio:btoa(bytes)};
  });
  assert.ok(result.peaks.every(peak=>peak>.05 && peak<1));
  await writeFile(resolve(out,'coast-dusk-titan.wav'),Buffer.from(result.audio,'base64'));
  console.log('Offline music peaks',result.peaks);
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}

async function checkDirector(page,mode,clip) {
  const panel = page.locator('.nu-director');
  const button = name => panel.getByRole('button',{name,exact:true});
  const original = await page.evaluate(async () => {
    const {bus}=await import('/src/core/event-bus.js');
    const {camera}=globalThis.__uo;
    bus.emit('cinema:open');
    return camera.zoom;
  });
  await panel.waitFor();
  await panel.locator('select').selectOption('2');
  await button('Close-up').click();
  await page.waitForFunction(()=>globalThis.__uo.camera.zoom===2);
  await page.evaluate(async () => {
    const {bus}=await import('/src/core/event-bus.js');
    const fire={type:3,sourceSerial:2,graphic:0x3709,lifetime:5000};
    bus.emit('fx:graphic',fire);
    bus.emit('fx:graphic',{...fire,sourceSerial:1,graphic:0x3728});
    bus.emit('fx:graphic',{...fire,graphic:0x36cb,hue:0x47});
  });
  await page.waitForFunction(()=>{
    const f=globalThis.__uo.gc.scene._effects.effects;
    return f.some(e=>e._refraction?.visible) && f.some(e=>e._ember) && f.some(e=>e._element && e.info.hue===0x47);
  });
  await page.screenshot({path:resolve(out,mode+'-director.png')});
  const photo=page.waitForEvent('download');
  await button('Photo PNG').click();
  await (await photo).saveAs(resolve(out,mode+'-photo.png'));
  await button('Reset').click();
  await button('Walk').click();
  await page.waitForFunction(()=>globalThis.__uo.gc.scene._director.panel.walk?.shots.length===1);
  await page.evaluate(()=>globalThis.__uo.camera.panBy(220,0));
  await page.waitForFunction(()=>globalThis.__uo.gc.scene._director.panel.walk?.shots.length===2);
  await page.evaluate(()=>globalThis.__uo.camera.resetPan());
  await button('Keep in album').click();
  await panel.getByText('Panorama saved in Album.').waitFor();
  await button('Album').click();
  await panel.locator('img').waitFor();
  await button('View panorama 1').click();
  await page.locator('dialog.nu-panorama img').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.nu-panorama').waitFor({state:'detached'});
  const panorama=page.waitForEvent('download');
  await button('PNG').click();
  await (await panorama).saveAs(resolve(out,mode+'-panorama.png'));
  await button('Remove').click();
  await button('Confirm').click();
  await panel.getByText('Walk through a town',{exact:false}).waitFor();
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>globalThis.__uo.camera.zoom),original);
  await page.waitForFunction(()=>!globalThis.__uo.gc.scene._effects.effects.length);
  await page.screenshot({path:resolve(out,mode+'-restored.png'),clip});
}

async function checkPhotography(page,mode,clip) {
  const folio = page.locator('dialog.vf-book');
  await page.evaluate(async () => {
    const service=globalThis.__uo.gc.scene._voyage;
    service.lastTab='Studio';
    await service.toggle();
  });
  assert.equal(await folio.getByText('Shard',{exact:true}).count(),0);
  await folio.getByText('Make a postcard').click();
  const caption=folio.getByPlaceholder('A moment in Britannia');
  await caption.fill('Under the lights of Britain');
  await folio.getByText('Moonstone').click();
  const [download]=await Promise.all([page.waitForEvent('download'),folio.getByText('Save postcard').click()]);
  await download.saveAs(resolve(out,mode+'-postcard.png'));
  await page.keyboard.press('Escape');

  await page.evaluate(async commands=>{
    const {gc,net,world}=globalThis.__uo;
    world.commandCatalogue={commands};
    net.nodeUONegotiated=true;
    gc.scene._voyage.lastTab='Shard';
    await gc.scene._voyage.toggle();
  },activities.map(a=>({name:a.command})));
  const cards=folio.locator('.vf-offers button');
  // The legacy lab alias and gmland are deliberately one travel card.
  assert.equal(await cards.count(),activities.filter(a=>a.command!=='lab').length);
  const narrow={width:375,height:720};
  await page.setViewportSize(narrow);
  await folio.getByText('History',{exact:true}).click();
  await cards.last().scrollIntoViewIfNeeded();
  assert.equal(await folio.locator('section').evaluate(s=>s.scrollWidth<=s.clientWidth+1),true);
  await page.setViewportSize({width:1060,height:750});
  await folio.getByText('Create',{exact:true}).click();
  await folio.getByRole('searchbox').fill('portraits');
  assert.equal(await cards.count(),1);
  await folio.screenshot({path:resolve(out,mode+'-folio.png')});
  await cards.first().click();
  assert.equal(await folio.count(),0);

  const model={body:400,name:'Orin of Britain',hue:0x8402,x:1453,y:1768,map:0};
  const worn=[{itemId:0x1515,layer:20,hue:0x15},{itemId:0x1f03,layer:22,hue:0x45},{itemId:0x203b,layer:11,hue:0x455}];
  const tiles=await page.evaluate(async ids=>{
    const {assets}=await import('/src/assets/asset-manager.js');
    return Object.fromEntries(ids.map(id=>[id,assets.tiledata.statics[id]]));
  },worn.map(i=>i.itemId));
  const photo=portrait(model,worn,tiles);
  photo.steps=Array.from({length:25},(_,i)=>[Math.round(5*Math.cos(i*.28)),Math.round(5*Math.sin(i*.28))]);
  photo.scene={origin:[0,1453,1768,-3],body:400,outfit:worn.map(({layer,itemId,hue})=>[layer,itemId,hue]),
    poses:Array.from({length:25},()=>[0,4]),events:[[2,'spell'],[9,'strike'],[18,'victory']]};
  const miniature=landscape({landAt:(_,x)=>({tileId:Number(x>=1454)})},[{name:'grass'},{name:'water'}],model);
  await page.evaluate(data=>{
    const {net,gc}=globalThis.__uo;
    net.nodeUONegotiated=false;
    net._handlers.get(0xb0)(Uint8Array.from(data));
    const g=gc.scene._ui.findGump(c=>c.isServerLayout && c.gumpSerial===0x53474c53);
    if (!g || g.node.children.some(c=>c.label==='Silverglass')) throw new Error('Standard gump unavailable');
    gc.scene._ui.removeGump(g);
    net.nodeUONegotiated=true;
  },[...displayGump({...develop(photo),serial:1,x:250,y:180})]);
  for (const [kind,item] of [['portrait',photo],['landscape',miniature]]) {
    const frame=develop(item);
    const packet=displayGump({...frame,serial:1,x:250,y:180});
    const bounds=await page.evaluate(({data,id})=>{
      const {net,gc}=globalThis.__uo;
      net._handlers.get(0xb0)(Uint8Array.from(data));
      const ui=gc.scene._ui;
      const g=ui.findGump(c=>c.isServerLayout && c.gumpSerial===id);
      if (!g?.node.children.some(child=>child.label==='Silverglass')) throw new Error('No Silverglass frame');
      const s=ui.scale || 1;
      return {x:g.x*s-10,y:g.y*s-10,width:500*s+20,height:350*s+20};
    },{data:[...packet],id:frame.gumpId});
    await page.waitForFunction(()=>globalThis.__uo.gc.scene._ui.gumps.some(g=>
      g.children.every(c=>!c._shimmer) && g.node.children.some(c=>
        c.label==='Silverglass' && c.children.some(b=>b.mask && b.children.length))));
    await page.mouse.move(20,50);
    await page.screenshot({path:resolve(out,mode+'-'+kind+'.png'),clip:bounds});
  }
  await page.evaluate(async ({data,close})=>{
    const {gc,net}=globalThis.__uo;
    const ui=gc.scene._ui;
    const picture=c=>c.isServerLayout && c.gumpSerial===0x53474c53;
    if (!ui.findGump(picture)) throw Error('Silverglass gump not open');
    net._handlers.get(0xbf)(Uint8Array.from(close));
    if (ui.findGump(picture)) throw Error('Server CloseGump did not remove the layout');
    const {handleNodeUOJsonMessage}=await import('/src/net/nodeuo-modern.js');
    handleNodeUOJsonMessage(net,{feature:'mods.channels',kind:'event',seq:7,
      payload:{namespace:'nodeuo.silverglass',data}});
  },{data:{...photo.scene,steps:Array.from({length:25},(_,i)=>[Math.floor(i/6),-1]),hue:1026},
    close:[...closeGump(0x53474c53)]});
  await page.waitForFunction(()=>{
    const echo=globalThis.__uo.gc.scene._terrainAtmosphere.echo;
    return echo.figure?._bodySprite?.visible && echo.node.alpha>.6 && performance.now()-echo.startTime>490;
  },null,{timeout:5800});
  await page.screenshot({path:resolve(out,mode+'-echo.png'),clip});
  await page.evaluate(()=>{
    const {gc,world}=globalThis.__uo;
    const echo=gc.scene._terrainAtmosphere.echo;
    echo.tick(echo.startTime+7000);
    if(echo.node || world.mobiles.size!==2) throw new Error('Echo leaked into the world');
  });
}
