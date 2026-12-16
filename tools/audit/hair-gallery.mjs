// Run after the Classic and Originals hair-portraits passes. All pictures
// link to the raw client captures. No game art is included with this tool.
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';

const out = resolve('artifacts/diorama/hair');
const file = join(out, 'index.html');
const looks = [
  ['restored', 'Chestnut', '1144 / 1144'],
  ['silver', 'Silver', '1102 / 1106'],
  ['helm', 'Open helm', '0x140A'],
  ['visor', 'Full visor', '0x1412'],
];
const photo = (pack, name, variant, caption) => `<a href="${pack}/${name}-${variant}.png">
<img alt="${caption}" src="${pack}/${name}-${variant}.png"></a>`;
const report = async (pack) => JSON.parse(await readFile(join(out, pack, 'report.json'), 'utf8'));
const classic = await report('classic'),
  originals = await report('originals');
assert.deepEqual(classic.views, originals.views);
assert.deepEqual(
  classic.views.map((v) => v.name),
  ['bare', 'silver', 'helm', 'visor', 'restored'],
);
const plates = ['classic', 'originals']
  .map(
    (pack, i) => `
  <article>
   <section id="${pack}">
    <header><div><small>NODEUO  /  BRITAIN</small>
    <h1>Hair &amp; beard <span>·</span> ${i ? 'NodeUO Originals' : 'Classic'}</h1></div>
    <b>WORLD 3D &nbsp; / &nbsp; PAPERDOLL</b></header>
    <main>${looks
      .map(
        ([name, label, id]) => `<div>
     <h2>${label} <small>${id}</small></h2>
     ${photo(pack, name, 'close', label + ' in the world')}
     ${photo(pack, name, 'paperdoll', label + ' in the paperdoll')}
    </div>`,
      )
      .join('')}</main>
   </section>
   <nav>
    <a href="${pack}/bare-world.png">Full scene</a>
    <a href="${pack}/preview-fit.png">Fitting room</a>
    <a href="${pack}/bare-close.png">Before changing equipment</a>
    <a href="${pack}/female/bare-paperdoll.png">Braids · paperdoll</a>
    <a href="${pack}/female/bare-close.png">Braids · world</a>
    <a href="${pack}/report.json">Equipment report</a>
   </nav>
  </article>`,
  )
  .join('');
const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<title>NodeUO · Hair and beard comparison</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0 auto;background:#080e11;color:#ebd9b7;font:17px Segoe UI,sans-serif;max-width:1512px}
section{padding:27px 28px;background:linear-gradient(120deg,#14272a,#0d181b 60%,#122627)}
header,h2{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
header{border-bottom:1px solid #816438;align-items:end;padding-bottom:15px}
h1,h2{font:normal 35px Georgia,serif;margin:4px 0 0}span{color:#8f7547}h2{font-size:23px;margin:17px 0 13px}
small,b{color:#75c5b9;font:600 13px Segoe UI,sans-serif;letter-spacing:1.55px}
b{color:#cab185;padding-bottom:4px}main{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
a{color:#85cfc2}img{display:block;width:100%;margin-top:11px;border:1px solid #554a35}
nav{display:flex;flex-wrap:wrap;gap:22px;padding:24px}
@media(max-width:980px){main{grid-template-columns:repeat(2,1fr)}}@media(max-width:520px){main{display:block}}
</style>${plates}</html>`;
await writeFile(file, html);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1512, height: 978 } });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => Promise.all(Array.from(document.images, (img) => img.decode())));
  for (const name of ['classic', 'originals'])
    await page.locator('#' + name).screenshot({ path: join(out, name + '.png') });
} finally {
  await browser.close();
}
