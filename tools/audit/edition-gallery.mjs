import {mkdir,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';

const out=resolve('artifacts/edition');
await mkdir(out,{recursive:true});
const scenes=[
  ['moonwell-2d','Moonwell','2D','GM Land · 5760, 1152','A passing rain front, the gate watch and early blossoms.'],
  ['moonwell-3d','Lantern square','3D','GM Land · 5760, 1152','Warm lanterns and the public waygate in evening rain.'],
  ['britain-2d','Britain','2D','Trammel · 1444, 1698','A rain front crossing the bank and the market street.'],
  ['britain-3d','After the storm','3D','Trammel · 1444, 1698','Evening light on wet stone and timber.'],
  ['shelter-2d','Under cover','2D','Trammel · 1439, 1691','Bank interior with the roof cut away. The rain continues outside.'],
  ['castle-3d','The castle bridge','3D','Trammel · 1406, 1626','The elevated timber deck at sunset, facing west.'],
  ['yew-3d','Ancient roots','3D','Trammel · 664, 859','The woods of Yew in daylight.'],
];
const packs=[['classic','Classic'],['originals','NodeUO Originals']];
for (const [file] of scenes)for(const [folder] of packs)await access(resolve(out,folder,file+'.png'));
const html=`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>NodeUO · A walk through Trammel</title>
<style>
*{box-sizing:border-box}
body{margin:0 auto;background:radial-gradient(ellipse at 30% 0,#1d3232,transparent 65vh),#0b1214;color:#f5e7cc;max-width:1850px;font:15px/1.6 system-ui;padding:4vw 4vw 8vw}
header,section>div{display:flex;justify-content:space-between;align-items:end;gap:12px;flex-wrap:wrap}
small,button,figcaption{font-size:12px;letter-spacing:1px;color:#a8d7cb}small{text-transform:uppercase;letter-spacing:3px}
h1,h2{font:400 clamp(30px,4vw,60px)/1.2 Georgia;margin:7px 0}
h2{font-size:clamp(24px,2.4vw,38px)}span{font:13px system-ui;color:#d3ad79;vertical-align:middle}
p{margin:6px 0;color:#a9bcb9}section{border-top:1px solid #48605880;margin-top:30px;padding:20px 0 0}
article{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1vw}
figure{margin:0}img{display:block;width:100%;height:auto;border-radius:4px;border:1px solid #625539}
figcaption{margin:12px 0 5px}a{cursor:zoom-in}
button{border:1px solid #486058;background:#122423;border-radius:5px;padding:10px 16px;cursor:pointer}
button[aria-pressed=true]{background:#98d5c6;color:#122423}
@media(max-width:850px){article{grid-template-columns:1fr}}
</style>
<header><div><small>NodeUO · Field notes</small><h1>A walk through Trammel</h1>
<p>Seven views in two art sets. Open a frame for the full screenshot.</p></div>
<nav>${['All','2D','3D'].map((m,i)=>`<button aria-pressed="${!i}">${m}</button>`).join(' ')}</nav></header>
${scenes.map(([file,title,mode,location,caption],i)=>`<section data-mode="${mode}">
<div><h2><span>0${i+1} &nbsp; / &nbsp; ${mode} &nbsp; &nbsp;</span>${title}</h2><span>${location}</span></div>
<p>${caption}</p><article>${packs.map(([folder,label])=>`<figure><figcaption>${label}</figcaption><a href="${folder}/${file}.png"><img loading="lazy" src="${folder}/${file}.png" alt="${title}, ${mode} · ${label}"></a></figure>`).join('')}</article>
</section>`).join('')}
<script>
for(const b of document.querySelectorAll('button'))b.onclick=()=>{
  for(const other of document.querySelectorAll('button'))other.setAttribute('aria-pressed',String(other===b));
  for(const s of document.querySelectorAll('section'))s.hidden=b.textContent!=='All'&&s.dataset.mode!==b.textContent;
}
</script></html>`;
await writeFile(resolve(out,'index.html'),html);
