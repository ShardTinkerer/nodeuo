import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from '../../../packages/extractor/safe-sharp.js';
import { writeAnimationComparison } from './gfxv2-animation-comparison.mjs';

const repository = resolve(import.meta.dirname, '../../..');
const probe = resolve(repository, '.profiles/gfxv2-ai-probe');
const artifact = resolve(repository, 'artifacts');
const images = resolve(artifact, 'gfxv2-comparison-images');
const assets = resolve(repository, 'apps/client/public/assets');
await mkdir(images, { recursive: true });
const { samples } = JSON.parse(await readFile(resolve(probe, 'report.json'), 'utf8'));
const manifests = {};
for (const kind of ['gump', 'land', 'static', 'texmap']) manifests[kind] = JSON.parse(await readFile(resolve(assets, `gfxv2/meta/${kind}.json`), 'utf8'));
const mobileIndex = JSON.parse(await readFile(resolve(assets, 'gfxv2/meta/mobiles-index.json'), 'utf8'));
const mobileBodies = JSON.parse(await readFile(resolve(assets, mobileIndex.shards[6].file), 'utf8')).bodies;
const customGumps = JSON.parse(await readFile(resolve(repository, 'apps/client/src/assets/gfxv2-paperdoll-art.json'), 'utf8'));
for (const id of Object.keys(customGumps).map(Number).filter((id) => id > 13)) {
  const tile = manifests.gump.tiles[id];
  samples.push({ kind: 'gump', id, w: tile.w, h: tile.h, file: `gump-${id}-art.png`,
    original: resolve(assets, tile.originalFile), additionalArt: true });
}
let complete = false;
try { complete = JSON.parse(await readFile(resolve(assets, 'gfxv2/ai4x/index.json'), 'utf8')).complete === true; } catch { /* preview samples */ }
const rows = [];
for (const sample of samples) {
  const { file, kind, id, w, h } = sample;
  const source = sample.original ?? resolve(probe, 'input', file);
  const { data } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x = w, y = h, right = 0, bottom = 0;
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) if (data[(py * w + px) * 4 + 3]) {
    x = Math.min(x, px); y = Math.min(y, py); right = Math.max(right, px); bottom = Math.max(bottom, py);
  }
  if (x === w) { x = y = 0; right = w - 1; bottom = h - 1; }
  let tile;
  if (kind === 'mobile') { const [body, frame] = id.split(':'); tile = mobileBodies[body].actions[4].dirs[0][frame]; }
  else tile = manifests[kind].tiles[id];
  const aiFile = kind === 'mobile' ? tile.customFile.replace('gfxv2/hd/', 'gfxv2/ai4x/hd/')
    : tile.file.replace('gfxv2/hd/', 'gfxv2/ai4x/hd/');
  const ready = complete;
  const variants = [
    { title: 'Classic 1×', source, name: `original-${file}`, pixelated: true },
  ];
  if (ready || !sample.additionalArt) variants.push({ title: ready ? 'AI 4× — plik klienta' : 'AI 4× — próbka modelu',
    source: ready ? resolve(assets, aiFile) : resolve(probe, 'realesrgan-x4plus', file), name: `4x-${file}` });
  if (!sample.additionalArt) variants.push({ title: 'AI 16× — próbka kaskadowa',
    source: resolve(probe, 'cascade-16x-general', file), name: `16x-${file}` });
  const custom = kind === 'gump' && customGumps[id] ? customGumps[id].file.split('/').at(-1)
    : kind === 'static' && [20034, 20035].includes(id) ? `wooden-chest-${id === 20034 ? 'east' : 'west'}-v1-4x.png` : null;
  if (custom) variants.push({ title: 'Imagegen — przeróbka artystyczna 4×',
    source: resolve(assets, '../custom/gfxv2', custom), name: custom });
  const panels = [];
  for (const variant of variants) {
    await copyFile(variant.source, resolve(images, variant.name));
    panels.push(`<figure><figcaption>${variant.title}</figcaption><div class="crop" style="--bw:${right - x + 1};--bh:${bottom - y + 1}"><img loading="lazy" alt="${kind} ${id}, ${variant.title}" class="${variant.pixelated ? 'pixels' : ''}" src="gfxv2-comparison-images/${variant.name}" style="--w:${w};--h:${h};--x:${x};--y:${y}"></div></figure>`);
  }
  rows.push(`<section data-kind="${kind}"><h2>${kind} · ${id} <small>${w} × ${h} jednostek logicznych</small></h2><div class="variants">${panels.join('')}</div></section>`);
}
const html = `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>GFX v2 — porównanie jakości</title>
<style>:root{--zoom:3;color-scheme:dark;font:16px system-ui;background:#101418;color:#e7e1d4}body{margin:0}header{padding:24px 5%;border-bottom:1px solid #5c4b2e;background:#1a1e21;position:sticky;top:0;z-index:2}h1{font:600 26px Georgia;margin:0 0 12px}p{line-height:1.55;max-width:1000px;color:#bdbbb6}label{display:inline-flex;gap:12px;align-items:center;margin-right:20px}select,input{accent-color:#c9a15c}main{padding:20px 5%}section{margin:30px 0 50px}h2{font-size:18px}small{font-weight:normal;color:#a9a9a5;margin-left:12px}.variants{display:flex;gap:24px;overflow:auto;padding-bottom:12px}figure{margin:0;min-width:200px;padding:16px;background:#20262a;border:1px solid #44494b;border-radius:8px}figcaption{margin-bottom:18px;font-size:14px;color:#d3b77c}.crop{position:relative;overflow:hidden;width:calc(var(--bw)*var(--zoom)*1px);height:calc(var(--bh)*var(--zoom)*1px);background-color:#303438;background-image:linear-gradient(45deg,#393e4225 25%,transparent 25%,transparent 75%,#393e4225 75%);background-size:18px 18px}img{position:absolute;max-width:none;width:calc(var(--w)*var(--zoom)*1px);height:calc(var(--h)*var(--zoom)*1px);left:calc(var(--x)*var(--zoom)*-1px);top:calc(var(--y)*var(--zoom)*-1px)}.pixels{image-rendering:pixelated}[hidden]{display:none}</style>
<header><h1>GFX v2 · upscale z artystycznym szlifem</h1><p>Wszystkie warianty mają taki sam rozmiar na ekranie. 16× oznacza dwa kolejne przebiegi Real-ESRGAN 4×, a dziesięć przeróbek imagegen jest osobnymi nadpisaniami. ${complete ? 'Kolumna 4× pokazuje gotowe pliki klienta po kontroli zawartości, alpha i hue.' : 'Kolumna 4× pokazuje próbki modelu; pełny eksport klienta jest jeszcze w toku.'}</p><label>Grupa <select id="kind"><option value="all">Wszystkie</option>${['gump','land','static','texmap','mobile'].map((k) => `<option>${k}</option>`).join('')}</select></label><label>Powiększenie podglądu <input id="zoom" type="range" min="1" max="8" step=".5" value="3"><output id="value">3×</output></label></header><main>${rows.join('')}</main>
<script>document.getElementById('zoom').addEventListener('input',e=>{document.documentElement.style.setProperty('--zoom',e.target.value);document.getElementById('value').textContent=e.target.value+'×'});document.getElementById('kind').addEventListener('change',e=>{document.querySelectorAll('section').forEach(s=>s.hidden=e.target.value!=='all'&&s.dataset.kind!==e.target.value)});</script></html>`;
await writeFile(resolve(artifact, 'gfxv2-comparison.html'), html.replace('</header>',
  '</header><p style="margin:20px 5%"><a style="color:#d3b77c" href="gfxv2-animation.html">Porównaj animacje Classic i AI 4×</a></p>'));
await writeAnimationComparison({ assets, artifact, complete, bodies: mobileBodies });
console.log(`Saved ${resolve(artifact, 'gfxv2-comparison.html')}: ${samples.length} samples, complete AI pack: ${complete}`);
