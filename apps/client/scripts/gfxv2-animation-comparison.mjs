import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function writeAnimationComparison({ assets, artifact, complete, bodies }) {
  const file = resolve(artifact, 'gfxv2-animation.html');
  const data = {}, images = new Map();
  if (complete) for (const body of [400, 401]) {
    data[body] = {};
    for (const action of [0, 2, 4, 9, 16]) {
      const source = bodies[body]?.actions[action];
      if (!source) continue;
      const dirs = {};
      for (const [dir, frames] of Object.entries(source.dirs)) {
        dirs[dir] = [];
        for (const frame of frames) {
          if (!frame) { dirs[dir].push(null); continue; }
          const urls = [];
          for (const path of [frame.originalFile, frame.customFile.replace('gfxv2/hd/', 'gfxv2/ai4x/hd/')]) {
            if (!images.has(path)) images.set(path, `data:image/png;base64,${(await readFile(resolve(assets, path))).toString('base64')}`);
            urls.push(path);
          }
          dirs[dir].push({ w: frame.w, h: frame.h, cx: frame.cx, cy: frame.cy, urls });
        }
      }
      data[body][action] = dirs;
    }
  }
  const html = `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GFX v2 — animacje</title>
<style>:root{color-scheme:dark;font:16px system-ui;color:#e7e1d4;background:#101418}body{margin:0;padding:24px 5%}h1{font:600 26px Georgia}p{color:#bdbbb6;line-height:1.55;max-width:1000px}a{color:#d3b77c}.controls{display:flex;gap:18px;flex-wrap:wrap;margin:24px 0}label{display:flex;gap:8px;align-items:center}button,select{padding:8px;color:inherit;background:#20262a;border:1px solid #786441}input{accent-color:#c9a15c}.panels{display:grid;grid-template-columns:repeat(2,minmax(260px,1fr));gap:24px}.panel{background:#20262a;border:1px solid #44494b;padding:16px;overflow:auto}h2{font:600 18px Georgia;color:#d3b77c}canvas{display:block;background:#303438}output{font-variant-numeric:tabular-nums}.frame{display:flex;gap:12px;margin-top:20px;align-items:center}.frame input{width:min(600px,70vw)}@media(max-width:650px){.panels{grid-template-columns:1fr}}</style>
<h1>GFX v2 · ciągłość animacji</h1><p>Classic 1× i gotowy remaster AI 4× są odtwarzane w tym samym tempie, z tymi samymi klatkami i punktem oparcia. Można zatrzymać obraz, zmienić kierunek lub przejść klatka po klatce. To podgląd surowych sylwetek; ubrana grupa 32 postaci jest osobnym testem klienta.</p><p><a href="gfxv2-comparison.html">Porównanie statycznej grafiki i przeróbek imagegen</a></p>
${complete ? `<div class="controls"><label>Sylwetka <select id="body"><option value="400">Męska</option><option value="401">Kobieca</option></select></label><label>Animacja <select id="action"></select></label><label>Kierunek <select id="direction">${Array.from({ length: 8 }, (_, i) => `<option>${i}</option>`).join('')}</select></label><label>Powiększenie <input id="zoom" type="range" min="1" max="8" value="4"><output id="zoomValue">4×</output></label><button id="play">Wstrzymaj</button></div><div class="panels"><div class="panel"><h2>Classic 1×</h2><canvas id="classic"></canvas></div><div class="panel"><h2>AI 4× · pliki klienta</h2><canvas id="ai"></canvas></div></div><div class="frame"><label>Klatka <input id="frame" type="range" min="0" max="0" value="0"></label><output id="frameValue"></output></div><p id="status" role="status">Ładowanie klatek…</p>` : '<p>Podgląd animacji będzie dostępny po zakończeniu i kontroli całego pakietu AI 4×.</p>'}
<script>
const data=${JSON.stringify(data)}, sources=${JSON.stringify(Object.fromEntries(images))};
if(Object.keys(data).length){
const ids=['body','action','direction','zoom','zoomValue','play','frame','frameValue','status','classic','ai'];const ui=Object.fromEntries(ids.map(id=>[id,document.getElementById(id)]));
const names={0:'Chód',2:'Bieg',4:'Stój',9:'Atak',16:'Zaklęcie'}, loaded=new Map();let playing=true,sequence=0,previous=0;
const ready=Promise.all(Object.entries(sources).map(([key,url])=>new Promise((done,reject)=>{const img=new Image();img.onload=()=>{loaded.set(key,img);done()};img.onerror=()=>reject(new Error(key));img.src=url}))).then(()=>{ui.status.textContent='Wszystkie '+loaded.size+' obrazy załadowane.';globalThis.animationReady=true;draw()}).catch(error=>{ui.status.textContent='Błąd ładowania: '+error.message;globalThis.animationError=error.message});
function frames(){const d=Number(ui.direction.value);return data[ui.body.value][ui.action.value][d>4?8-d:d]||[]}
function actions(){ui.action.replaceChildren(...Object.keys(data[ui.body.value]).map(key=>{const option=document.createElement('option');option.value=key;option.textContent=names[key]||key;return option}));reset()}
function reset(){sequence=0;ui.frame.max=Math.max(0,frames().length-1);ui.frame.value=0;draw()}
function draw(){const rows=frames(),f=rows[sequence%Math.max(1,rows.length)],zoom=Number(ui.zoom.value);ui.frame.value=sequence;ui.frameValue.textContent=(sequence+1)+' / '+rows.length;ui.zoomValue.textContent=zoom+'×';
for(const [index,canvas] of [ui.classic,ui.ai].entries()){canvas.width=140*zoom;canvas.height=120*zoom;const ctx=canvas.getContext('2d');ctx.strokeStyle='#b4945a66';ctx.beginPath();ctx.moveTo(0,110*zoom);ctx.lineTo(canvas.width,110*zoom);ctx.stroke();ctx.save();ctx.translate(70*zoom,110*zoom);ctx.scale(Number(ui.direction.value)>4?-zoom:zoom,zoom);ctx.imageSmoothingEnabled=index===1;if(f&&loaded.has(f.urls[index]))ctx.drawImage(loaded.get(f.urls[index]),-f.cx,-(f.h+f.cy),f.w,f.h);ctx.restore();}}
ui.body.addEventListener('change',actions);ui.action.addEventListener('change',reset);ui.direction.addEventListener('change',reset);ui.zoom.addEventListener('input',draw);ui.frame.addEventListener('input',()=>{playing=false;ui.play.textContent='Odtwarzaj';sequence=Number(ui.frame.value);draw()});ui.play.addEventListener('click',()=>{playing=!playing;ui.play.textContent=playing?'Wstrzymaj':'Odtwarzaj'});
function tick(time){if(playing&&globalThis.animationReady&&time-previous>=1000/12){sequence=(sequence+1)%Math.max(1,frames().length);previous=time;draw()}requestAnimationFrame(tick)}actions();requestAnimationFrame(tick);
}
</script></html>`;
  await writeFile(file, html);
  console.log(`Saved ${file}: ${images.size} embedded original/AI animation images`);
}
