import { access, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';

// Build an offline viewer. Verify the equipment, including hue and layer,
// before showing the two independent browser sessions as a matching pair.
const folder = fileURLToPath(new URL('../../artifacts/diorama/atelier/', import.meta.url));
const file = (...names) => path.join(folder, ...names);
const packs = process.argv.includes('--classic-only')
  ? { classic: 'Classic' }
  : { classic: 'Classic', originals: 'Originals' };
const looks = { leather: 'Leather', chain: 'Chainmail', plate: 'Plate armour', mage: 'Mage' };
const scenes = { world: 'Daylight', sunset: 'Sunset', fit: 'Fitting room', detail: 'Close-up' };
const studies = {
  native: '2D layers',
  'leather-studio': 'Studio',
  torso: 'Armour',
  face: 'Face',
  turn: 'Turn',
  'leather-face': 'Portrait',
};
const options = [packs, looks, scenes];
let baseline;
for (const pack of Object.keys(packs)) {
  const { pack: id, views } = JSON.parse(await readFile(file(pack, 'report.json'), 'utf8'));
  assert.equal(pack, id);
  assert.deepEqual(
    views.map((v) => v.name),
    Object.keys(looks),
    'Run the complete --atelier-portraits route',
  );
  const actors = views.map(({ body, gear }) => [body, gear.sort((a, b) => a[0] - b[0])]);
  baseline ??= actors;
  assert.deepEqual(actors, baseline, 'Worn equipment differs between captures');
  for (const name of Object.keys(looks)) {
    for (const shot of ['paperdoll', ...Object.keys(scenes)])
      await access(file(pack, name + '-' + shot + '.png'));
  }
  for (const name of Object.keys(studies)) await access(file(pack, name + '.png'));
}
const controls = options.map(
  (group, i) =>
    `<nav aria-label="${['Art set', 'Outfit', 'Scene'][i]}">${Object.entries(group)
      .map(([v, label]) => `<button data-index="${i}" value="${v}">${label}</button>`)
      .join('')}</nav>`,
);
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NodeUO · Trammel wardrobe</title>
<style>
*{box-sizing:border-box}html{background:#071013;color:#f5e7cc;font:15px/1.35 'Segoe UI',sans-serif}
body{margin:0 auto;max-width:1670px;padding:24px 3vw;background:radial-gradient(ellipse at 29% 15%,#192e30,transparent 58%)}
header,.bar,nav,footer,#study{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,.bar,footer{justify-content:space-between}
header{margin-bottom:20px}h1{font:normal clamp(27px,2.4vw,36px) Georgia,serif;margin:3px 0}
small,figcaption{font-size:12px;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:#e5be79}
nav{gap:4px}button{background:#101f22;color:#e3ddcd;padding:8px 17px;border-radius:4px;font:inherit;border:1px solid #354749;cursor:pointer}
button[aria-pressed=true]{border-color:#5ca398;background:#17413e;color:#dbfff5}header button[aria-pressed=true]{background:#4b3822;border-color:#c59752;color:#ffe5b4}
button:hover,a:hover{color:white;border-color:#ffd99d}a{color:#9ed7ce;text-decoration:none}
.bar{border-top:1px solid #a68e594f;padding:14px 0 0}
main{display:grid;grid-template-columns:0.865fr 1.532fr;gap:20px;margin-top:18px}
figure{margin:0;min-width:0}figcaption{margin-bottom:8px;color:#d9bd87}img{display:block;width:100%;border:1px solid #7f693e;border-radius:5px}
footer{padding:18px 0;color:#9daead;font-size:14px}#study{gap:16px}
@media(max-width:820px){main{grid-template-columns:1fr}figure:first-child{max-width:515px;margin:auto}button{padding:6px 9px}footer{align-items:flex-start}}
</style>
<header><div><small>NodeUO &nbsp; / &nbsp; Trammel</small><h1>The wardrobe of Britain</h1></div>${controls[0]}</header>
<div class="bar">${controls[1]}${controls[2]}</div>
<main aria-live="polite">
<figure><figcaption id="caption"></figcaption><a id="left"><img alt=""></a></figure>
<figure><figcaption id="scene"></figcaption><a id="right"><img alt=""></a></figure>
</main>
<footer><div id="study"><small>Leather studies</small>${Object.entries(studies)
  .map(([v, title]) => `<a data-view="${v}">${title}</a>`)
  .join('')}</div>
<span>← → Outfit &nbsp; · &nbsp; Select an image for full size</span></footer>
<script>
const groups=${JSON.stringify(options)};
const get=id=>document.getElementById(id);
let state;
function draw(){
 const parts=location.hash.slice(1).split('/');
 state=groups.map((g,i)=>Object.hasOwn(g,parts[i])?parts[i]:Object.keys(g)[0]);
 const [pack,outfit,scene]=state;
 for(const b of document.querySelectorAll('button'))b.setAttribute('aria-pressed',state[+b.dataset.index]===b.value);
 get('caption').textContent=groups[0][pack]+'   /   Paperdoll   /   '+groups[1][outfit];
 get('scene').textContent=(['fit','detail'].includes(scene)?'Preview':'World 3D')+'   /   '+groups[2][scene];
 for(const [id,kind,label] of [['left','paperdoll','caption'],['right',scene,'scene']]){
   const link=get(id), image=link.querySelector('img');
   link.href=pack+'/'+outfit+'-'+kind+'.png';
   image.alt=get(label).textContent;
   if(image.src!==link.href) image.src=link.href;
 }
 for(const a of document.querySelectorAll('[data-view]'))a.href=pack+'/'+a.dataset.view+'.png';
}
function choose(i,key){state[i]=key; location.hash=state.join('/')}
for (const b of document.querySelectorAll('button')) b.onclick=()=>choose(+b.dataset.index,b.value);
window.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||!['ArrowRight','ArrowLeft'].includes(e.key))return;
 const keys=Object.keys(groups[1]);
 choose(1,keys[(keys.indexOf(state[1])+(e.key==='ArrowRight'?1:-1)+keys.length)%keys.length]);
});
window.addEventListener('hashchange',draw);
draw();
</script></html>`;
await writeFile(file('index.html'), html);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1480, height: 940 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(pathToFileURL(file('index.html')).href);
  for (const pack of Object.keys(packs)) {
    await page.locator('button[value="' + pack + '"]').click();
    for (const look of Object.keys(looks)) {
      await page.locator('button[value="' + look + '"]').click();
      await page.waitForFunction(
        (prefix) => document.getElementById('right').getAttribute('href') === prefix + '-world.png',
        pack + '/' + look,
      );
      await page.evaluate(async () => {
        for (const image of document.images) await image.decode();
      });
      await page.locator('body').screenshot({ path: file(pack + '-' + look + '.png') });
    }
  }
  await page.keyboard.press('ArrowRight');
  await page.waitForURL(/\/leather\/world$/);
  await page.getByText('Sunset', { exact: true }).click();
  await page.waitForURL(/\/leather\/sunset$/);
  await page.setViewportSize({ width: 390, height: 815 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log(file('index.html'));
} finally {
  await browser.close();
}
