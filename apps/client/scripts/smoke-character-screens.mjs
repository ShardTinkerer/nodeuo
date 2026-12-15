import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = resolve(process.env.UI_CAPTURE || '.screenshots/menus/creation');
await mkdir(out, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false } });
await server.listen();
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  const shot = async name => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({path:resolve(out, name + '.png')});
    const overflow = await page.locator('.uo-login-surface').evaluate(p => {
      const r = p.getBoundingClientRect();
      return Math.max(-r.left, -r.top, r.right - innerWidth, r.bottom - innerHeight,
        ...[p, ...p.querySelectorAll('.uo-login-content, .uo-creation-content, .uo-appearance-form')]
          .map(el => el.scrollWidth - el.clientWidth));
    });
    assert.ok(overflow <= 2, name + ' overflow ' + overflow);
  };
  const noPack = process.argv.includes('--no-pack');
  let townRequests = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/custom/npc-dialog/town-blue-hour-v1.webp') townRequests++;
  });
  if (noPack) {
    await page.route('**/custom/nodeuo-originals/**', route => route.fulfill({ status:404, body:'' }));
  } else if (process.argv.includes('--originals')) {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('testProfile')) {
        localStorage.setItem('uo.graphicsVersion', 'originals');
        sessionStorage.setItem('testProfile','set');
      }
    });
  }
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('#m-account');
  await page.waitForSelector('#uo-splash', {state:'detached'});
  await page.waitForFunction(() => !document.querySelector('#m-graphics-choice') || !!document.querySelector('#m-graphics'));
  if (noPack) assert.equal(await page.locator('#m-graphics').count(), 0);
  await page.waitForSelector('.with-valley-at-dawn.with-astrolabe');
  await shot('login');
  assert.equal(townRequests, 0, 'Login downloaded the backup illustration before it was needed');
  await page.click('#m-register');
  await shot('registration');
  await page.setViewportSize({width:1366,height:768});
  await shot('registration-laptop');
  const submit = await page.locator('#m-login').boundingBox();
  assert.ok(submit.y + submit.height <= 768, 'submit should be in view');
  await page.fill('#m-account','Mira');
  await page.fill('#m-password','example-test');
  await page.fill('#m-confirm','example-typo');
  await page.click('#m-login');
  assert.match(await page.textContent('#m-msg'), /do not match/);
  await page.click('#m-sign-in');
  assert.equal(await page.inputValue('#m-password'), '');
  await page.fill('#m-account', '');
  await page.setViewportSize({width:375,height:740});
  await shot('login-mobile');
  await page.setViewportSize({width:1366,height:768});
  if (!process.argv.includes('--auth')) {
    await page.evaluate(() => {
      const scene = globalThis.__uo.gc.scene;
      scene._servers=[{index:1,name:'Britannia',fullPercent:12},{index:2,name:'Trammel',fullPercent:20}];
      scene._setStep('ServerSelection');
    });
    await shot('worlds');
    await page.locator('.uo-server-row').first().press('ArrowDown');
    assert.equal(await page.locator('.uo-server-row').last().getAttribute('aria-selected'), 'true');
    await page.evaluate(() => {
      const scene = globalThis.__uo.gc.scene;
      scene._slotCount=7;
      scene._characters=Array.from({length:7},(_,slot)=>({slot,name:['Eleanor','Ulric','Valeria'][slot] || ''}));
      scene._cities=['New Haven','Britain','Trinsic','Moonglow','Yew','Magincia','Skara Brae','Vesper','Minoc']
        .map((name,index)=>({name,area:'Britannia',index}));
      scene._setStep('CharacterSelection');
    });
    await page.click('[data-slot="0"]');
    await shot('roster');
    await page.click('#cs-new');
    await page.click('#cc-next');
    assert.equal(await page.getAttribute('#cc-name', 'aria-invalid'), 'true');
    await page.fill('#cc-name','Arielle');
    await page.waitForSelector('.uo-preview-canvas',{timeout:30000});
    await shot('appearance');
    await page.setViewportSize({width:375,height:740});
    await shot('appearance-mobile');
    await page.setViewportSize({width:1366,height:768});
    await page.press('#cc-name', 'Enter');
    await page.waitForSelector('.with-profession-portraits');
    await shot('professions');
    await page.setViewportSize({width:375,height:740});
    await shot('professions-mobile');
    await page.setViewportSize({width:1366,height:768});
    await page.locator('.uo-prof-row').first().press('ArrowDown');
    assert.equal(await page.locator('.uo-prof-row').nth(4).getAttribute('aria-selected'), 'true');
    await page.press('.uo-prof-row[data-id="0"]', 'Enter');
    await shot('skills');
    const slider = page.locator('.uo-stat input[type=range]').first();
    await slider.press('ArrowLeft');
    assert.equal(await page.inputValue('#cc-str'), '59');
    await page.click('#cc-next');
    assert.match(await page.textContent('#cc-msg'), /Stats must total/);
    await page.fill('#cc-str','60');
    assert.equal(await slider.inputValue(),'60');
    await page.setViewportSize({width:375,height:740});
    await shot('skills-mobile');
    await page.setViewportSize({width:1366,height:768});
    await page.click('#cc-next');
    await page.waitForSelector('.with-starting-cities');
    await page.locator('.uo-city-row').first().press('ArrowRight');
    assert.equal(await page.locator('.uo-city-row').nth(1).getAttribute('aria-selected'), 'true');
    await shot('city');
    await page.click('#cc-back');
    await page.waitForSelector('#cc-str');
    await page.evaluate(() => {
      const scene = globalThis.__uo.gc.scene;
      scene._setStep('EnteringBritania');
      scene._setLoadingProgress(0.82, 'Streaming nearby world');
    });
    await shot('loading');
    await page.evaluate(() => {
      globalThis.__uo.gc.scene._setStep('PopUpMessage','Your connection to this shard was interrupted.');
    });
    await shot('dialog');
  }
  if (noPack) {
    await page.route('**/custom/ui/valley-at-dawn.webp', route => route.fulfill({ status:404, body:'' }));
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForSelector('.uo-login-ambient.with-town');
    const background = await page.locator('#uo-login-bg').evaluate(el => window.getComputedStyle(el).backgroundImage);
    assert.match(background, /town-blue-hour-v1\.webp/);
  }
  assert.deepEqual(errors,[]);
  console.log('[smoke:character-screens] passed', out);
} finally {
  await browser.close();
  await server.close();
}
