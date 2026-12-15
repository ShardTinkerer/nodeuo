// Run from apps/server with the public mobile atlas extracted. No login,
// writes to definitions or external requests. Use the actual frame decoder.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { animationBodySnapshot, animationFramePng } from '../src/admin/animation-catalog.js';

const { chromium } = createRequire(new URL('../../client/package.json', import.meta.url))('playwright');
const root = resolve(import.meta.dirname, '../src/admin');
const out = resolve(root, '../../../../artifacts/atmosphere');
const read = file => readFile(resolve(root, file), 'utf8');
const css = (await read('studio.html')).split('<style>')[1].split('</style>')[0];
const snapshot = animationBodySnapshot(12);
const action = snapshot.resolvedActions.walk;
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
try {
  const page = await browser.newPage({viewport:{width:820,height:660},reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const html = '<style>' + await read('admin.css') + css + '</style><div id="editor"></div>';
  const requests = [];
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({contentType:'text/html',body:html});
    const frame = path.match(/^\/api\/animations\/frame\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/);
    if (frame || path === '/api/studio/body-art/12') {
      const args = frame ? frame.slice(1).map(Number) : [12,action,0,0];
      if (frame) requests.push(args);
      const png = await animationFramePng(...args);
      if (png) return route.fulfill({contentType:'image/png',body:png});
    }
    await route.fulfill({status:404,body:''});
  });
  await page.goto('http://studio.test/');
  await page.addScriptTag({path:resolve(root,'studio-workbenches.js')});
  const render = body => page.evaluate(({body,snapshot}) => {
    const root = document.querySelector('#editor'), domain = 'mobiles';
    const value = {bodyId:body,definitionId:'crimson-drake',name:'Crimson drake',ai:'aggressive',hp:420,str:180,dex:75,int:95};
    root.innerHTML = window.ContentStudioWorkbench.render(domain,value);
    window.ContentStudioWorkbench.wire({root,value,domain,canEdit:false,
      beforeMutate(){throw new Error('Preview mutated the definition');},
      request: async (_,url) => url === '/api/animations/body/12' ? snapshot : {}});
  },{body,snapshot});
  await render(12);
  const canvas = page.locator('[data-motion-screen]');
  await canvas.waitFor({state:'visible'});
  const toggle = page.locator('[data-motion-toggle]');
  assert.equal(await toggle.innerText(),'Play');
  assert.equal(requests[0][1],action);
  const pixels = () => canvas.evaluate(c => c.toDataURL());
  const first = await pixels();
  await toggle.click();
  await page.waitForFunction(() => Number(document.querySelector('[data-motion-seek]').value) > 1);
  await toggle.click();
  const stopped = await pixels();
  assert.notEqual(stopped,first);
  await page.waitForTimeout(275);
  assert.equal(await pixels(),stopped);
  await page.locator('[data-motion-facing]').selectOption('0');
  await canvas.waitFor({state:'visible'});
  assert.equal(requests.at(-1)[2],3);
  assert.equal(await canvas.evaluate(c => c.getContext('2d').getTransform().a),-1);
  await page.locator('[data-motion-action]').selectOption(String(snapshot.resolvedActions.attack));
  await canvas.waitFor({state:'visible'});
  assert.equal(requests.at(-1)[1],snapshot.resolvedActions.attack);
  await page.locator('[data-motion-seek]').fill('2');
  assert.equal(await toggle.innerText(),'Play');
  await mkdir(out,{recursive:true});
  await page.locator('[data-motion]').screenshot({path:resolve(out,'creature-studio.png')});
  await page.setViewportSize({width:380,height:800});
  assert.ok(await page.locator('[data-motion]').evaluate(el => el.scrollWidth <= el.clientWidth));
  await render(65535);
  await page.locator('[data-still-missing]').waitFor({state:'visible'});
  assert.equal(await toggle.isDisabled(),true);
  assert.deepEqual(errors,[]);
  console.log('Creature Studio render, reduced motion, playback, mirror, action, scrub, narrow view and missing assets passed.');
} finally {
  await browser.close();
}
