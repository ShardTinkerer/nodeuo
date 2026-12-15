// Isolated browser smoke with the real saved catalogue and route implementation.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { spellPreview } from '../src/admin/studio-spell-preview.js';

const { chromium } = createRequire(new URL('../../client/package.json', import.meta.url))('playwright');
const root = resolve(import.meta.dirname, '../src/admin');
const out = resolve(root, '../../../../artifacts/atmosphere');
const scriptsDir = resolve(root, '../../../scripts/src');
const read = file => readFile(resolve(root, file), 'utf8');
const css = (await read('studio.html')).split('<style>')[1].split('</style>')[0];
const spells = JSON.parse(await readFile(resolve(scriptsDir, 'data/config/spells.json')));
const reagents = JSON.parse(await readFile(resolve(scriptsDir, 'data/config/reagents.json')));
for (const spell of Object.values(spells)) {
  const result = await spellPreview({spell}, [], scriptsDir);
  assert.deepEqual(result.errors,[],spell.name);
  assert.equal(result.executed,false);
}
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
try {
  const page = await browser.newPage({viewport:{width:820,height:970}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const html = '<style>' + await read('admin.css') + css + '</style><div class="studio-panel" id="editor"></div>';
  await page.route('**/*', route => new URL(route.request().url()).pathname === '/'
    ? route.fulfill({contentType:'text/html',body:html}) : route.fulfill({status:404,body:''}));
  await page.goto('http://studio.test/');
  await page.addScriptTag({path:resolve(root,'studio-workbenches.js')});
  await page.exposeFunction('checkCast', data => spellPreview(data,[],scriptsDir));
  const render = (value,recordKey,file) => page.evaluate(({value,recordKey,file,spells}) => {
    const root = document.querySelector('#editor'), domain = 'spells';
    root.innerHTML = window.ContentStudioWorkbench.render(domain,value,file,recordKey);
    window.ContentStudioWorkbench.wire({root,value,domain,recordKey,canEdit:false,
      beforeMutate(){throw new Error('Sample changed the draft');},
      request: async (method,url,body) => {
        if (url === '/api/studio/sandbox/spell' && method === 'POST') return window.checkCast(body);
        if (url.includes('data-tree/file')) return {data:spells};
        return {spells: Object.values(spells).map(s=>({name:s.name,path:'spells/'+s.script}))};
      }});
  },{value,recordKey,file,spells});
  await render(reagents['reagent-garlic'],'reagent-garlic','config/reagents.json');
  assert.equal(await page.locator('[data-cast]').count(),0);
  assert.match(await page.locator('[data-reagent-uses]').innerText(),/Create Food/);
  assert.equal(await page.locator('[data-quick-path="itemId"]').inputValue(),String(reagents['reagent-garlic'].itemId));
  await render(spells[33],'33','config/spells.json');
  assert.equal(await page.locator('[data-reagent-uses]').count(),0);
  assert.equal(await page.locator('[data-quick-path="targetKind"]').inputValue(),'location');
  await page.locator('[data-cast-run]').click();
  const next=page.locator('[data-cast-next]');
  await next.click();
  assert.match(await page.locator('[data-cast-focus]').innerText(),/location/);
  await next.click();
  assert.equal(await page.locator('.cast-items img').count(),spells[33].reagents.length);
  await next.click();
  await mkdir(out,{recursive:true});
  await page.locator('[data-cast]').screenshot({path:resolve(out,'spell-studio.png')});
  await page.locator('[data-cast-mana]').fill('0');
  await page.locator('[data-cast-mana]').press('Tab');
  await page.locator('[data-state=stop][data-idx="2"]').waitFor();
  await page.locator('[data-cast-back]').click();
  assert.match(await page.locator('[data-cast-focus]').innerText(),/Sample stops here/i);
  await page.locator('[data-cast-mana]').fill('100');
  await page.locator('[data-cast-mana]').press('Tab');
  await page.locator('[data-state=next][data-idx="2"]').waitFor();
  await page.locator('[data-cast-roll]').fill('99');
  await page.locator('[data-cast-roll]').press('Tab');
  await page.locator('[data-state=stop][data-idx="3"]').waitFor();
  await page.locator('[data-idx="6"]').click();
  assert.match(await page.locator('[data-cast-focus]').innerText(),/Not reached/i);
  assert.deepEqual(errors,[]);
  console.log(Object.keys(spells).length+' spell definitions, reagent references, targeting, cost, failure and step controls passed.');
} finally {
  await browser.close();
}
