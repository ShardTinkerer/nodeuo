import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readImagegenLibrary } from '../../../packages/extractor/gfxv2-imagegen-library.mjs';

const root = resolve(import.meta.dirname, '../../..');
const publicRoot = resolve(root, 'apps/client/public');
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const index = await readImagegenLibrary();
const mobileIndex = await json(resolve(publicRoot, 'assets/gfxv2/ai4x/meta/mobiles-index.json'));
const shard = await json(resolve(publicRoot, 'assets', mobileIndex.shards[Math.floor(200 / mobileIndex.shardSize)].file));
const frames = shard.bodies[200].actions[1].dirs[0];
const images = {}, rows = [];
for (const frame of frames) {
  const art = index.replacements[frame.customFile];
  assert.ok(art, `Missing approved Imagegen frame ${frame.customFile}`);
  assert.equal(art.w, frame.w); assert.equal(art.h, frame.h); assert.equal(art.scale, 4);
  const paths = [`assets/${frame.originalFile}`, `assets/${frame.customFile}`, art.file.replace(/^\//, '')];
  for (const path of paths) images[path] = `data:image/png;base64,${(await readFile(resolve(publicRoot, path))).toString('base64')}`;
  rows.push({ w: frame.w, h: frame.h, cx: frame.cx, cy: frame.cy, paths });
}
const labels = ['Classic 1×', 'Real-ESRGAN 4×', 'Imagegen · pliki klienta 4×'];
const html = `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GFX v2 · animacja konia po Imagegen</title>
<style>:root{color-scheme:dark;background:#121b1d;color:#e6dfcd;font:15px system-ui;--zoom:4}body{margin:0;padding:24px}h1{font:27px Georgia}p{color:#b9c2ba;max-width:1000px;line-height:1.6}a{color:#d5b47a}.controls{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin:24px 0}label{display:flex;gap:10px;align-items:center}button{padding:8px;background:#293431;color:inherit;border:1px solid #978365}.panels{display:flex;gap:16px;overflow-x:auto}figure{margin:0;background:#293532;padding:16px;border:1px solid #62716b}figcaption{color:#d5b47a;margin-bottom:12px}canvas{display:block;background:#384542}.strip{display:grid;grid-template-columns:repeat(5,314px);gap:12px;overflow-x:auto;margin-bottom:30px}.strip canvas{width:280px;height:440px}.strip figcaption{font-size:12px}h2{font:21px Georgia}#status{color:#c5bd9f}</style>
<h1>Koń · pięć klatek przerysowanych przez Imagegen</h1><p>Body 200, action 1, direction 0. Wszystkie pięć klatek ma zatwierdzony plik Imagegen. Oryginał, upscale i pliki klienta korzystają z tych samych klatek, tempa oraz niezmienionych punktów odniesienia cx/cy. Linia na podglądzie pokazuje punkt odniesienia animacji, nie najniższy kopyt każdej pozy. To jeden kierunek jednej animacji; pozostała biblioteka nadal czeka na przerysowanie.</p><p><a href="gfxv2-imagegen-comparison.html">Wszystkie zaakceptowane grafiki i ich źródła</a></p>
<div class="controls"><button id="play">Wstrzymaj</button><label>Klatka <input id="frame" type="range" min="0" max="4" value="0"><output id="frame-value">1 / 5</output></label><label>Tempo <input id="fps" type="range" min="2" max="20" value="8"><output id="fps-value">8 FPS</output></label><label>Skala <input id="zoom" type="range" min="1" max="8" value="4"><output id="zoom-value">4×</output></label></div>
<div class="panels">${labels.map((label,i)=>`<figure><figcaption>${label}</figcaption><canvas id="live-${i}"></canvas></figure>`).join('')}</div><p id="status">Ładowanie…</p>
<h2>Wszystkie klatki w stałym punkcie odniesienia</h2>${labels.map((label,i)=>`<h3>${label}</h3><div class="strip">${rows.map((_,f)=>`<figure><figcaption>Klatka ${f+1}</figcaption><canvas data-variant="${i}" data-frame="${f}"></canvas></figure>`).join('')}</div>`).join('')}
<script>
const frames=${JSON.stringify(rows)},sources=${JSON.stringify(images)},loaded=new Map();let playing=true,current=0,previous=0;
const ui=Object.fromEntries(['play','frame','frame-value','fps','fps-value','zoom','zoom-value','status'].map(id=>[id,document.getElementById(id)]));
function paint(canvas,frame,variant,zoom){canvas.width=70*zoom;canvas.height=110*zoom;const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=variant!==0;ctx.strokeStyle='#dbbe7370';ctx.beginPath();ctx.moveTo(0,80*zoom);ctx.lineTo(canvas.width,80*zoom);ctx.stroke();ctx.drawImage(loaded.get(frame.paths[variant]),(35-frame.cx)*zoom,(80-frame.h-frame.cy)*zoom,frame.w*zoom,frame.h*zoom);}
function draw(){for(let i=0;i<3;i++)paint(document.getElementById('live-'+i),frames[current],i,Number(ui.zoom.value));ui.frame.value=current;ui['frame-value'].textContent=(current+1)+' / '+frames.length;}
Promise.all(Object.entries(sources).map(([key,url])=>new Promise((done,reject)=>{const img=new Image();img.onload=()=>{loaded.set(key,img);done();};img.onerror=()=>reject(new Error(key));img.src=url;}))).then(()=>{document.querySelectorAll('[data-variant]').forEach(canvas=>paint(canvas,frames[canvas.dataset.frame],Number(canvas.dataset.variant),4));globalThis.animationAudit={decoded:loaded.size,approvedFrames:frames.length,body:200,action:1,direction:0};globalThis.animationReady=true;ui.status.textContent=frames.length+' / '+frames.length+' zatwierdzonych klatek · '+loaded.size+' zdekodowanych plików';draw();}).catch(error=>{globalThis.animationError=error.message;ui.status.textContent=error.message;});
ui.play.addEventListener('click',()=>{playing=!playing;ui.play.textContent=playing?'Wstrzymaj':'Odtwarzaj';});ui.frame.addEventListener('input',()=>{playing=false;ui.play.textContent='Odtwarzaj';current=Number(ui.frame.value);draw();});ui.zoom.addEventListener('input',()=>{ui['zoom-value'].textContent=ui.zoom.value+'×';if(globalThis.animationReady)draw();});ui.fps.addEventListener('input',()=>{ui['fps-value'].textContent=ui.fps.value+' FPS';});
function tick(time){if(playing&&globalThis.animationReady&&time-previous>=1000/Number(ui.fps.value)){current=(current+1)%frames.length;previous=time;draw();}requestAnimationFrame(tick);}requestAnimationFrame(tick);
</script></html>`;
await mkdir(resolve(root,'artifacts'),{recursive:true});
await writeFile(resolve(root,'artifacts/gfxv2-imagegen-animation.html'),html);
console.log(JSON.stringify({body:200,action:1,direction:0,approvedFrames:rows.length,embeddedImages:Object.keys(images).length}));
