// Compare two unmodified captures of the same character and outfit.
// Save a copy of the previous hair-portraits directory before running
// diorama-browser.mjs --hair-portraits --refinement with each pack.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';

const out = resolve('artifacts/diorama/refinement');
const load = async (side, pack) => JSON.parse(await readFile(join(out, side, pack, 'report.json'), 'utf8'));
const packs = ['classic', 'originals'];
const variants = [
  ['restored', 'Chestnut', '1144 · 1144'],
  ['silver', 'Silver', '1102 · 1106'],
  ['helm', 'Open helm', '0x140A'],
  ['visor', 'Closed visor', '0x1412'],
];
const looks = variants.slice();
if (process.argv.includes('--female')) looks.push(['braids', 'Braids', '1144']);
const sides = ['before', 'after'];
const shot = (src, label) => `<a href="${src}.png"><img alt="${label}" src="${src}.png"></a>`;
const list = [];
const reports = {};
for (const pack of packs) {
  const title = pack === 'classic' ? 'Classic' : 'NodeUO Originals';
  const [before, after] = await Promise.all(sides.map((side) => load(side, pack)));
  const appearance = ({ views }) => views.map(({ body, name, gear }) => ({ body, name, gear }));
  assert.deepEqual(appearance(before), appearance(after), pack + ' gear or dye mismatch');
  assert.equal(after.pack, pack);
  assert.deepEqual(
    after.views.map((v) => v.name),
    ['bare', ...variants.slice(1).map((v) => v[0]), 'restored'],
  );
  reports[pack] = after.views;
  if (process.argv.includes('--female')) {
    const [old, current] = await Promise.all(sides.map((side) => load(side, pack + '/female')));
    assert.deepEqual(appearance(old), appearance(current), pack + ' braids or dye mismatch');
    assert.equal(current.views[0].body, 401);
    reports[pack] = [...reports[pack], ...current.views];
  }
  const pair = (look, kind) =>
    sides
      .map(
        (side, i) => `<figure><figcaption class="${side}">${i ? 'After' : 'Before'}</figcaption>
    ${shot([side, pack, (look === 'braids' ? 'female/bare' : look) + '-' + kind].join('/'), [title, look, kind, side].join(' '))}</figure>`,
      )
      .join('');
  list.push(`<article id="${pack}"><h1>${title}</h1>
   <div class="pair">${shot('after/' + pack + '/studio', 'Hearth light')}${shot('after/' + pack + '/moon', 'Moonlight')}</div>
   ${looks
     .map(
       ([look, label, detail]) => `<section id="${pack}-${look}">
     <header><span>NODEUO &nbsp; / &nbsp; ${title}</span><b>${label} &nbsp; · &nbsp; ${detail}</b></header>
     <h2>Paperdoll</h2><div class="pair portrait">${pair(look, 'paperdoll')}</div>
     <h2>Britain &nbsp; · &nbsp; World 3D</h2><div class="pair">${pair(look, 'close')}</div>
     </section>
     <details><summary>Full scene and fitting room</summary>
     <div class="pair">${pair(look, 'world')}${pair(look, 'fit')}</div>
    ${look === 'restored' ? '<a href="after/' + pack + '/stride.png">In motion · Britain</a>' : ''}</details>`,
     )
     .join('')}</article>`);
}
assert.deepEqual(reports.classic, reports.originals, 'Model or gear differed between packs');
const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<title>NodeUO · Character comparison</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1392px;background:#070e11;color:#efd9b7;font:17px/1.5 Segoe UI,sans-serif}
article{margin:36px 0}section{margin-top:24px;padding:24px;background:linear-gradient(137deg,#152928,#091317 55%,#122526)}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
nav{position:sticky;top:0;background:#091518;padding:10px 24px;z-index:1}
header{border-bottom:1px solid #735b38;padding-bottom:15px}
h1,h2{font:normal 30px Georgia,serif;text-align:center;margin:15px 0 0}
h1{margin-bottom:20px}span,b,figcaption,nav{font:bold 17px Segoe UI,sans-serif;letter-spacing:1.75px;color:#dcbd8a}
figcaption{text-transform:uppercase;text-align:center;margin:-18px 0 11px}span,.after,a{color:#8fdbca}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
figure{margin:0}img{display:block;width:100%;border:1px solid #6c5739;margin:auto}
.portrait img{width:auto;max-width:100%}details{padding:10px 14px}summary{cursor:pointer;margin-bottom:26px}
@media(max-width:800px){figcaption{margin:8px}header,span,b,nav,figcaption{font-size:12px}section{padding:8px}h2{font-size:20px}}
</style><nav><a href="#classic">Classic</a><a href="#originals">NodeUO Originals</a></nav>
${list.join('')}</html>`;
const file = join(out, 'index.html');
await writeFile(file, html);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1392, height: 1800 } });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(async () => {
    document.querySelector('nav').style.display = 'none';
    await Promise.all(Array.from(document.images, (img) => img.decode()));
    for (const pair of document.querySelectorAll('.pair')) {
      const [a, b] = pair.querySelectorAll('img');
      if (a.naturalWidth !== b.naturalWidth || a.naturalHeight !== b.naturalHeight)
        throw Error(a.alt + ' framing mismatch');
    }
  });
  for (const pack of packs)
    for (const [look] of looks) {
      await page
        .locator('#' + pack + '-' + look)
        .screenshot({ path: join(out, pack + (look === 'restored' ? '' : '-' + look) + '.png') });
    }
} finally {
  await browser.close();
}
