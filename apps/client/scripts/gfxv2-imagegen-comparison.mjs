import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from '../../../packages/extractor/safe-sharp.js';
import { readImagegenLibrary } from '../../../packages/extractor/gfxv2-imagegen-library.mjs';

const root = resolve(import.meta.dirname, '../../..');
const publicRoot = resolve(root, 'apps/client/public');
const index = await readImagegenLibrary();
const encode = buffer => `data:image/png;base64,${buffer.toString('base64')}`;
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const counts = {}, sections = [];
for (const [source, art] of Object.entries(index.replacements).sort((a,b) =>
  (b[1].completedAt ?? '').localeCompare(a[1].completedAt ?? ''))) {
  const key = source.replace('gfxv2/ai4x/hd/', ''), kind = key.split('/')[0];
  counts[kind] = (counts[kind] ?? 0) + 1;
  const original = await readFile(resolve(publicRoot, 'assets/gfxv2/original', key));
  const neural = await readFile(resolve(publicRoot, 'assets', source));
  const artistic = await readFile(resolve(publicRoot, art.file.replace(/^\//, '')));
  const { data, info } = await sharp(original).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3]) {
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  const panels = [['Oryginał 1×', original, 'pixelated'], ['Upscale Real-ESRGAN 4×', neural, ''],
    ['Artystyczne przerysowanie Imagegen 4×', artistic, '']].map(([label, buffer, className]) =>
    `<figure><figcaption>${label}</figcaption><div class="crop" style="--bw:${right-left+1};--bh:${bottom-top+1}"><img class="${className}" alt="${escape(key)} · ${label}" src="${encode(buffer)}" style="--w:${art.w};--h:${art.h};--x:${left};--y:${top}"></div></figure>`).join('');
  sections.push(`<section data-kind="${kind}"><h2>${escape(key)} <small>${art.w} × ${art.h} jednostek w grze</small></h2><div class="panels">${panels}</div></section>`);
}
const html = `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GFX v2 — postęp artystycznej obróbki Imagegen</title>
<style>:root{color-scheme:dark;--zoom:3;font:15px system-ui;background:#111719;color:#e9e1cf}body{margin:0}header{position:sticky;top:0;z-index:2;padding:24px 5%;background:#172022;border-bottom:1px solid #9b8055}h1{font:26px Georgia;margin:0 0 12px}p{max-width:1000px;line-height:1.6;color:#c2c2b4}label{display:inline-flex;align-items:center;gap:12px;margin-right:24px}main{padding:16px 5%}h2{font-size:16px}small{font-weight:400;color:#aaa}.panels{display:flex;gap:18px;overflow-x:auto;padding-bottom:16px}section{margin:24px 0 48px}figure{flex:0 0 auto;margin:0;min-width:190px;padding:16px;background:#222b2d;border:1px solid #58615d;border-radius:6px}figcaption{margin-bottom:18px;color:#d8bd87}.crop{overflow:hidden;position:relative;width:calc(var(--bw)*var(--zoom)*1px);height:calc(var(--bh)*var(--zoom)*1px);background:#384044}img{position:absolute;width:calc(var(--w)*var(--zoom)*1px);height:calc(var(--h)*var(--zoom)*1px);max-width:none;left:calc(var(--x)*var(--zoom)*-1px);top:calc(var(--y)*var(--zoom)*-1px)}.pixelated{image-rendering:pixelated}[hidden]{display:none}</style>
<header><h1>Artystyczne przerysowanie całej biblioteki — postęp</h1><p><b>${index.completedSprites} / ${index.totalSprites.toLocaleString('pl-PL')} zasobów po Imagegen.</b> Pozostałe ${index.totalSprites-index.completedSprites} czekają w kolejce. Ta galeria pokazuje wyłącznie faktyczne, zatwierdzone pliki klienta, obok źródła i zwykłego upscale. Wszystkie warianty mają ten sam rozmiar logiczny. Generowanie w tle nie jest uruchomione.</p><label>Grupa <select id="kind"><option value="all">Wszystkie</option>${Object.keys(counts).map(kind=>`<option>${kind}</option>`).join('')}</select></label><label>Skala podglądu <input id="zoom" type="range" min="1" max="8" step=".5" value="3"><output id="value">3×</output></label></header><main>${sections.join('')}</main>
<script>document.querySelector('#kind').addEventListener('change',e=>document.querySelectorAll('section').forEach(s=>s.hidden=e.target.value!=='all'&&s.dataset.kind!==e.target.value));document.querySelector('#zoom').addEventListener('input',e=>{document.documentElement.style.setProperty('--zoom',e.target.value);document.querySelector('#value').textContent=e.target.value+'×'});</script></html>`;
await mkdir(resolve(root, 'artifacts'), { recursive: true });
await writeFile(resolve(root, 'artifacts/gfxv2-imagegen-comparison.html'), html);
await writeFile(resolve(root, 'artifacts/gfxv2-imagegen-progress.json'), JSON.stringify({ updatedAt: index.updatedAt,
  completed: index.completedSprites, total: index.totalSprites, pending: index.totalSprites-index.completedSprites,
  backgroundGenerationRunning: false, counts, galleryImages: sections.length*3 }, null, 2));
console.log(JSON.stringify({ completed: index.completedSprites, total: index.totalSprites, counts, galleryImages: sections.length*3 }));
