import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Compose a local-only contact sheet from independent browser runs. Never
// substitute the other art set if a capture or the private pack is missing.
const base = fileURLToPath(new URL('../../artifacts/', import.meta.url));
const output = path.join(base, 'visual-tour');
const views = [];
async function frame(file) {
  const bytes = await readFile(path.join(base, file));
  if (bytes.toString('ascii', 1, 4) !== 'PNG') throw Error('Missing PNG: ' + file);
  return { src: '../' + file, w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
}
async function chapter(section, prefix, rows) {
  for (const [name, title, description] of rows) {
    const files = ['classic', 'originals'].map(
      (set) =>
        prefix(set) + '/' + (name === 'strike' && set === 'originals' ? 'originals-' : '') + name + '.png',
    );
    const [classic, originals] = await Promise.all(files.map(frame));
    if (classic.w !== originals.w || classic.h !== originals.h)
      throw Error('Capture dimensions differ: ' + name);
    views.push({ section, name, title, description, classic, originals });
  }
}
await chapter('Trammel', (set) => 'diorama/horizon' + (set === 'classic' ? '' : '-originals'), [
  [
    'old-roofs-sky',
    'Last light over Britain',
    'The sunset catches the brickwork, flue and weathered timbers. Look for soot just below the rim.',
  ],
  [
    'britain-docks-day',
    'The far bank',
    'The low-detail landscape follows the sampled terrain across the harbour.',
  ],
  [
    'castle-bridge-day',
    'The castle approach',
    'The deck continues through the arch. The river passes beneath it.',
  ],
  [
    'britain-bank-night',
    'After closing time',
    'A warm window against the silhouettes of Britain after dark.',
  ],
  ['bank-window-sky', 'Leaded glass', 'Rain across the exterior face of the window.'],
  ['bank-interior-day', 'Inside the bank', 'Window light and contact shadows on the covered side.'],
  ['yew-day', 'Beneath the canopy', 'Yew at ground level, with the distant tree line beyond the walls.'],
  ['falls-day', 'White water', 'Watch the banks and the transition from still to falling water.'],
]);
await chapter('Portraits', (set) => 'diorama/portraits/' + set, [
  ['orc', 'Orc', 'Jaw, brow and tusks, seen in the light under the arch.'],
  ['troll', 'Troll', 'A different centre of gravity, shoulder line and jaw.'],
  ['gray-goblin', 'Grey goblin', 'Compare the face, limb proportions and stance with the orc.'],
  ['skeleton', 'Skeleton', 'Articulated bone, rib cage and gaps between the limbs.'],
  ['zombie', 'Zombie', 'Asymmetric posture and clothing in motion.'],
  ['timber-wolf', 'Timber wolf', 'The coat follows the volume of the animal.'],
  [
    'horse',
    'Horse',
    'A curved muzzle and continuous neck, with the grain of the coat running around the body.',
  ],
  [
    'crimson-dragon',
    'Crimson dragon',
    'In the shadow of the bridge, with overlapping scales and moving wings.',
  ],
  ['elian', 'Elian', 'A close view of clothing, headwear and hands in daylight.'],
]);
await chapter('Portraits', () => 'diorama', [
  ['strike', 'Face to face', 'A live exchange on a temporary shard. The server decides the hit and damage.'],
]);
await chapter('Enhanced 2D', (set) => 'enhanced-2d/' + set, [
  ['market-light', 'Market day', 'Lighting around the market and its visitors.'],
  ['bridge-rain', 'Rain on the bridge', 'The castle approach in wet weather, looking down from the map.'],
  [
    'nightfall',
    'Nightfall',
    'A dark finish on local panels. Window positions and targets are independent of their skin.',
  ],
  ['shard-theme', 'A window from the shard', 'Standard background art is restyled at the original bounds.'],
  ['window-presets', 'Workspaces', 'Positioning and saving movable windows per character.'],
  [
    'pixel-2x',
    'Two pixels to one',
    'An integer zoom stop, captured at 2×. Open a full image to inspect its pixels.',
  ],
  [
    'spell-aim',
    'A healing spell',
    'A target request on a disposable shard. Aiming remains under player control.',
  ],
  [
    'spell-flight',
    'A spell in flight',
    'Scripted Spellweaving projectile for comparing the two renderers at the same stage.',
  ],
  ['spell-break', 'Interrupted', 'Scripted cast interruption and fading feedback.'],
  ['tracks', 'Passing tracks', 'A scripted series of steps to make the footprints reproducible.'],
  ['living-bloom', 'Wild garden', 'A living workshop on the test shard.'],
]);
await chapter('Fitting & F8', (set) => 'diorama/runway/' + set, [
  ['worn', 'The working outfit', 'Inspect the currently worn layers and save a personal set.'],
  [
    'fitting',
    'At the dye table',
    'An item from the pack, with a temporary dye. The live item keeps its hue.',
  ],
  ['isometric', 'Leaving the map', 'The camera follows the character from the isometric view.'],
  ['passage', 'Over the shoulder', 'An intermediate frame from the flight to first person.'],
  ['gate', 'At the Moonwell', 'The view from the character at sunset.'],
  ['shoulder', 'Step back', 'The same location with the camera behind the player.'],
]);
const studio = await frame('diorama/admin-rig-review.png');
await mkdir(output, { recursive: true });
await writeFile(
  path.join(output, 'index.html'),
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NodeUO · A field journal</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;width:min(1800px,95vw);background:radial-gradient(ellipse at 42% 0,#163334,#0a1519 56%,#070f12);min-height:100vh;color:#e3e1d7;font:15px/1.5 system-ui,sans-serif}
header,nav,.line,figcaption,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header{margin:1.55rem 0 1.1rem;justify-content:space-between;border-bottom:1px solid #6b5938;padding-bottom:.9rem}
b,small,strong,footer,figcaption{color:#e8c588}b,small{text-transform:uppercase;letter-spacing:.18em;font-size:12px}
h1,h2{font-weight:normal;font-family:Georgia,serif;margin:0}h1{font-size:clamp(23px,3vw,39px)}h2{font-size:clamp(24px,2.1vw,35px);margin-right:auto}
button,select{cursor:pointer;background:#102328;color:#dbddcf;padding:8px 13px;border:1px solid #495951;border-radius:4px;font:inherit}
button:hover,a:hover,select:hover{color:#ffdc95;border-color:#c49d5a}button[aria-pressed=true]{color:#ffe1a3;background:#25403b;border-color:#b59257}
main{margin-top:12px}p{color:#bdd1ce;margin:.3rem 0 1rem}
#frames{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
figure{margin:0}figcaption{justify-content:space-between;margin-bottom:5px}
img{display:block;width:100%;border-radius:3px}figure img,#wipe{border:1px solid #886d40}
a{color:#8ed8cc;text-underline-offset:3px}#wipe{position:relative;margin:0 auto;width:min(100%,108vh);touch-action:pan-y}#wipe img+img,#wipe input,#mark{position:absolute;inset:0}#mark{width:2px;background:#ffe5a0;box-shadow:0 0 4px #000;pointer-events:none}
#mark::before{content:'❮ ❯';position:absolute;top:50%;left:0;transform:translate(-50%,-50%);padding:4px 8px;white-space:nowrap;background:#092226;color:#f5dc9c;border:1px solid #b49255;border-radius:20px}
#wipe input{opacity:0;cursor:ew-resize;width:100%;height:100%;margin:0}#wipe:focus-within{outline:2px solid #84d4bb}
#frames.compare img{display:none}#strip{margin:18px 0;display:flex;gap:10px;overflow-x:auto;padding:2px 2px 10px;scrollbar-color:#506763 transparent}
#strip button{padding:4px;flex:0 0 148px;font-size:13px}#strip img{height:82px;object-fit:cover;margin-bottom:3px}
footer{padding:16px 0;border-top:1px solid #39474a;justify-content:space-between;font-size:13px}
@media(max-width:780px){#frames:not(.compare){grid-template-columns:1fr}#frames.compare a{font-size:12px}button{padding:7px}small{font-size:10px}}
</style>
<header><div><b>NodeUO &nbsp; / &nbsp; Field journal</b><h1>Two views of Britannia</h1></div><nav aria-label="Scenes"></nav></header>
<div class="line"><small id="count"></small><h2 id="title" aria-live="polite"></h2>
<button id="prev" aria-label="Previous scene">←</button><button id="next" aria-label="Next scene">→</button><button id="toggle" aria-pressed="false">Compare</button></div>
<p id="note"></p>
<main><div id="frames"></div>
<div id="wipe" hidden><img alt="Classic"><img alt="Originals"><span id="mark"></span><input aria-label="Classic and Originals split" type="range" min="0" max="100" value="50"></div>
<div id="strip" aria-label="Choose a view"></div></main>
<footer><span>Independent browser captures · Moving actors, lighting and timing may differ. Use ← and → to browse.</span>
<a href="${studio.src}" target="_blank" rel="noopener">3D Studio &nbsp; / &nbsp; Field review ↗</a></footer>
<script>
const views=${JSON.stringify(views)}, $=s=>document.querySelector(s), wipe=$('#wipe'), range=$('input');
const button=(title,fn)=>{const b=document.createElement('button');b.textContent=title;b.onclick=fn;return b};
let current=0;
for(const name of new Set(views.map(v=>v.section)))$('nav').append(button(name,()=>jump(views.findIndex(v=>v.section===name))));
const sets=['classic','originals'];
for(const name of sets){
 const item=document.createElement('figure');
 item.innerHTML='<figcaption><strong></strong><a target="_blank" rel="noopener"></a></figcaption><img>';
 item.querySelector('strong').textContent=name[0].toUpperCase()+name.slice(1);
 $('#frames').append(item);
}
function show(){
 const row=views[current],both=!wipe.hidden;
 $('#title').textContent=row.title;
 $('#note').textContent=row.description;
 $('#count').textContent=String(current+1).padStart(2,'0')+' / '+views.length;
 for(const el of $('nav').children)el.setAttribute('aria-pressed',el.textContent===row.section);
 sets.forEach((name,i)=>{
  const photo=row[name], box=$('#frames').children[i], link=box.querySelector('a');
  link.href=photo.src;link.textContent=photo.w+' × '+photo.h+' ↗';
  const picture=box.querySelector('img');
  picture.alt=row.title+' · '+name;picture.src=photo.src;
  if(both)wipe.children[i].src=photo.src;
 });
 const strip=$('#strip');
 if(strip.dataset.group!==row.section){
  strip.replaceChildren();strip.dataset.group=row.section;
  views.forEach((v,i)=>{
   if(v.section!==row.section)return;
   const el=button(v.title,()=>jump(i)),img=new Image();img.alt='';img.src=v.classic.src;
   el.prepend(img);el.dataset.id=i;strip.append(el);
  });
 }
 for(const el of strip.children){
  const on=+el.dataset.id===current;el.setAttribute('aria-pressed',on);
  if(on)strip.scrollLeft=Math.max(0,el.offsetLeft-strip.offsetLeft-strip.clientWidth/2+el.clientWidth/2);
 }
}
function jump(i){current=(i+views.length)%views.length;location.hash=views[current].name;show()}
function read(){current=Math.max(0,views.findIndex(v=>v.name===location.hash.slice(1)));show()}
window.onhashchange=read;
$('#prev').onclick=()=>jump(current-1);$('#next').onclick=()=>jump(current+1);
$('#toggle').onclick=()=>{wipe.hidden=!wipe.hidden;$('#frames').classList.toggle('compare',!wipe.hidden);$('#toggle').setAttribute('aria-pressed',!wipe.hidden);show()};
range.oninput=()=>{wipe.children[1].style.clipPath='inset(0 0 0 '+range.value+'%)';$('#mark').style.left=range.value+'%'};
window.onkeydown=e=>{if(e.target===range||e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(current+(e.key==='ArrowLeft'?-1:1))}};
range.oninput();read();
</script></html>`,
);
console.log(views.length + ' pairs plus a studio review in ' + output);
