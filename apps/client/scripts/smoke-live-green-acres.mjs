import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

async function checkLanterns(page, lab, out) {
  const serial = await page.evaluate(() => window.__uo.world.player.serial);
  const travel = (zone) => lab.request('go', { serial, zone });
  const preset = async (hour, target) => {
    await lab.request('climate', { hour, weather: 254 });
    await page.waitForFunction(
      (level) => Math.abs(window.__uo.gc.scene._light._displayLevel - level) < 0.6,
      target,
      { timeout: 14000 },
    );
  };
  const frame = async (name) => {
    await page.waitForTimeout(650);
    const png = await page.screenshot({ path: out + '/' + name + '.png' });
    const pixels = await sharp(png)
      .extract({ left: 55, top: 100, width: 1100, height: 430 })
      .greyscale()
      .raw()
      .toBuffer();
    const light = await page.evaluate(() => window.__uo.gc.scene._light.frameStats.apertures);
    const luminance = pixels.reduce((sum, p) => sum + p, 0) / pixels.length;
    console.log(name, 'luminance', luminance.toFixed(2), 'light apertures', light);
    return { luminance, light };
  };
  await travel('lamps');
  await page.waitForFunction(() => window.__uo.world.player.x === 5782);
  await lab.request('light', { lit: true });
  await preset(12, 0);
  const day = await frame('lanterns-noon');
  await preset(0, 24);
  const night = await frame('lanterns-midnight');
  await lab.request('light', { lit: false });
  const dark = await frame('lanterns-off');
  assert(night.luminance < day.luminance * 0.8, 'Midnight must visibly darken the street');
  assert(
    night.light > dark.light && night.luminance > dark.luminance + 1,
    'Lanterns must illuminate the street',
  );
  await lab.request('light', { lit: true });
  await preset(5, 12);
  await frame('lanterns-dawn');
  await preset(23, 12);
  await frame('lanterns-dusk');
  await travel('harbor');
  await page.waitForFunction(() => Math.abs(window.__uo.world.player.x - 3076) <= 12);
  await preset(12, 0);
  await frame('sea-trials');
  await travel('gate');
  await page.waitForFunction(() => window.__uo.world.player.x === 5760);
  await page.waitForTimeout(800);
}

async function checkStaffJoin(browser, lab, vitePort) {
  const session = {
    token: 'test-only',
    account: 'webtest',
    source: 'account',
    freshUntil: Date.now() + 300_000,
  };
  let serial;
  for (const create of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
    page.setDefaultTimeout(45_000);
    try {
      // Use the real redirect and the expected origin without depending on
      // an existing developer server or competing for its port.
      await page.route('http://localhost:5173/**', (route) => {
        const url = new URL(route.request().url());
        url.host = '127.0.0.1:' + vitePort;
        return route.continue({ url: url.href });
      });
      await page.addInitScript(() => {
        if (location.origin !== 'http://localhost:5173') return;
        localStorage.setItem(
          'uo.profile',
          JSON.stringify({ login: { autoLogin: true, autoReconnect: true } }),
        );
        localStorage.setItem('uo.login.account', 'ordinary');
        localStorage.setItem('uo.lab.login.account', 'tester');
      });
      const { adminPort, ticket } = await lab.launch(session, () => 'GM', 'game');
      await page
        .goto(`http://127.0.0.1:${adminPort}/login#gmLaunch=${ticket}`, { waitUntil: 'commit' })
        .catch(() => {
          throw Error('GM Land sign-in navigation failed.');
        });
      await page.waitForFunction(() => location.origin === 'http://localhost:5173' && !location.hash);
      if (create) {
        await page.click('#cs-new');
        await page.fill('#cc-name', 'Alwen');
        await page.click('#cc-next');
        await page.click('#cc-next');
        await page.click('#cc-finish');
      }
      await page.waitForFunction(() => window.__uo?.world?.player?.x === 5760 && window.__uo.gc.scene?._ui);
      assert(
        await page.evaluate(
          () =>
            !location.hash &&
            localStorage.getItem('uo.login.account') === 'ordinary' &&
            localStorage.getItem('uo.lab.login.account') === 'tester' &&
            !/gmJoin=|staff_[a-f0-9]{20}/.test(JSON.stringify([localStorage, sessionStorage])),
        ),
      );
      await lab.request('poll');
      const player = lab.info.players.find((p) => p.name === 'Alwen');
      assert.equal(player?.role, 'GM');
      if (create) serial = player.serial;
      else {
        assert.equal(player.serial, serial);
        lab.revokeSession(session.token);
        for (let i = 0; i < 50 && lab.info.players.some((p) => p.serial === serial); i++) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          await lab.request('poll');
        }
        assert(
          !lab.info.players.some((p) => p.serial === serial),
          'Revoking the session must end the game connection.',
        );
        const me = await page.request.get(`http://127.0.0.1:${adminPort}/api/auth/me`);
        assert.equal(me.status(), 401);
      }
    } finally {
      await page.close();
    }
  }
  console.log('GM Land web sign-in, first character and automatic re-entry OK');
}

export async function renderLab(lab) {
  const root = resolve(import.meta.dirname, '..');
  const out = resolve(root, '../../artifacts/gm-land');
  await mkdir(out, { recursive: true });
  const vite = await createServer({ root, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
  let browser, page;
  try {
    await vite.listen();
    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
    await page.addInitScript(() =>
      localStorage.setItem('uo.viewport.v2', JSON.stringify({ w: 1250, h: 650 })),
    );
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on('pageerror', (err) => {
      errors.push(err.message);
      console.error(err.message);
    });
    await page.goto(
      'http://127.0.0.1:' +
        vite.httpServer.address().port +
        '/?runtimeAudit=1&graphicsVersion=classic&gmLand=' +
        lab.ports.ws +
        '&gmAdmin=' +
        lab.ports.admin,
      { waitUntil: 'commit' },
    );
    await page.waitForSelector('#m-password');
    assert.equal(await page.inputValue('#m-port'), String(lab.ports.ws));
    assert.equal(await page.inputValue('#m-account'), 'architect');
    await page.fill('#m-password', lab.pass);
    await page.click('#m-login');
    await page.locator('.uo-char-slot[data-slot="0"]').dblclick();
    await page.waitForFunction(() => window.__uo?.world?.player?.x === 5760 && window.__uo.gc.scene?._ui);
    await page.evaluate(() => {
      window.__uo.bus.on('gump:open', (p) => {
        window.bookId = p.gumpSerial;
        window.labInfo = p;
      });
    });
    await page.waitForTimeout(3000);
    assert(
      await page.evaluate(() => {
        const zoom = window.__uo.gc.scene._zoomInBtn.toGlobal({ x: 13, y: 13 });
        return !document.elementFromPoint(zoom.x, zoom.y)?.closest('#uo-cmd-panel');
      }),
      'The collapsed command button must not sit on the zoom button.',
    );
    await checkLanterns(page, lab, out);
    await page.screenshot({ path: out + '/moonwell.png' });
    const beforeZoom = await page.evaluate(async () => {
      const { camera } = await import('/src/renderer/camera.js');
      const count = window.__uo.world.items.size;
      camera.setZoom(0.5);
      return count;
    });
    await page.waitForFunction((count) => window.__uo.world.items.size > count + 30, beforeZoom, {
      timeout: 15000,
    });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: out + '/town-wide.png' });
    await page.evaluate(async () => {
      const {inspectWorld}=await import('/src/ui/world-inspector.js');
      inspectWorld(window.__uo.gc.scene,0);
    });
    await page.waitForSelector('.nodeuo-inspector output');
    await page.waitForTimeout(700);
    await page.screenshot({path:out+'/inspector.png'});
    console.log('Inspector',await page.locator('.nodeuo-inspector output').innerText());
    if(process.argv.includes('--walk')){
      await page.click('[data-walk]');
      await page.waitForFunction(()=>document.querySelector('.nodeuo-inspector footer')?.textContent.includes('18 samples'),null,{timeout:85000});
      console.log(await page.locator('.nodeuo-inspector footer').innerText());
    }
    await page.click('.nodeuo-inspector [data-close]');
    await page.evaluate(async () => (await import('/src/renderer/camera.js')).camera.setZoom(1));
    // Test the actual clickable Map toolbar control with Commands expanded.
    await page.click('#uo-cmd-head');
    await page.waitForSelector('#uo-cmd-panel:not(.is-collapsed) .uo-cmd-row');
    const map = await page.evaluate(() => {
      const scene = window.__uo.gc.scene;
      const button = scene._ui
        .findGump((g) => g.type === 'topbar')
        .children.find((c) => c.kind === 'minimap');
      const p = button.node.toGlobal({ x: button.width / 2, y: button.height / 2 });
      const zoom = scene._zoomInBtn.toGlobal({ x: 13, y: 13 });
      return {
        x: p.x,
        y: p.y,
        zoomClear: !document.elementFromPoint(zoom.x, zoom.y)?.closest('#uo-cmd-panel'),
      };
    });
    assert(map.zoomClear, 'Commands must leave the zoom controls clear');
    await page.mouse.click(map.x, map.y);
    await page.mouse.move(900, 450);
    await page.waitForFunction(() => window.__uo.gc.scene._ui.findGump((g) => g.type === 'minimap') != null);
    await page.waitForTimeout(800);
    await page.screenshot({ path: out + '/local-map.png' });
    await page.mouse.click(map.x, map.y);
    await page.click('#uo-cmd-head');
    for (const [command, id] of [
      ['gmland', 0x474d4c42],
      ['dreamwalk', 0x41535452],
    ]) {
      await page.evaluate(async (cmd) => {
        const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
        window.__uo.net.send(buildUnicodeSpeech('[' + cmd));
      }, command);
      await page.waitForFunction((v) => window.bookId === v, id, { timeout: 10000 });
      await page.waitForTimeout(1300);
      await page.screenshot({ path: out + '/' + command + '.png' });
      if (command === 'gmland') {
        const clickControl = async (id) => {
          const [x, y] = await page.evaluate((id) => {
            const menu = window.__uo.gc.scene._ui.findGump((g) => g.gumpSerial === 0x474d4c42);
            const control = menu.children.find((c) => (id ? c.buttonId === id : c.entryId === 1));
            const point = control.node.toGlobal({ x: 82, y: 10 });
            return [point.x, point.y];
          }, id);
          await page.mouse.click(x, y);
        };
        await clickControl(65);
        await page.waitForFunction(() => window.labInfo.textLines.includes('Climate gardens'));
        await page.screenshot({ path: out + '/studios.png' });
        await clickControl(10);
        await page.waitForFunction(() => window.labInfo.textLines.includes('Field guide'));
        await clickControl(114);
        await page.waitForFunction(() => window.labInfo.textLines[0].includes('Field guide'));
        await page.waitForTimeout(700);
        await page.screenshot({ path: out + '/field-guide.png' });
        await clickControl(12);
        await page.waitForFunction(() => window.labInfo.textLines[0].includes('Housing'));
        await page.waitForTimeout(700);
        await page.screenshot({ path: out + '/housing.png' });
        await clickControl(11);
        await page.waitForFunction(() => window.labInfo.textLines[0].includes('Creatures'), null, {
          timeout: 6000,
        });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: out + '/creatures.png' });
        await clickControl(0);
        await page.keyboard.type('ogre');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.labInfo.textLines.includes('ogre'), null, { timeout: 6000 });
        assert(
          await page.evaluate(
            () => !window.__uo.gc.scene._ui.gumps.some((g) => ['options', 'party'].includes(g._toggleKey)),
          ),
          'Typing a query must not activate hotkeys.',
        );
        await page.setViewportSize({ width: 720, height: 640 });
        await page.waitForTimeout(500);
        assert(
          await page.evaluate(() => {
            const bar = window.__uo.gc.scene._ui.findGump((g) => g.type === 'actionbar');
            const edge = bar.node.toGlobal({ x: 0, y: bar.height });
            return ['.uo-hud-panel', '#uo-journal'].every(
              (s) => edge.y < document.querySelector(s).getBoundingClientRect().top,
            );
          }),
          'On small displays the action bar must clear the debug and journal panels.',
        );
        await clickControl(101);
        await page.waitForFunction(() => window.labInfo.textLines.includes('Point · 1'), null, {
          timeout: 6000,
        });
        await page.waitForTimeout(750);
        await page.screenshot({ path: out + '/summon-small.png' });
        await page.setViewportSize({ width: 1280, height: 840 });
      }
      if (command === 'dreamwalk') {
        await page.evaluate(async () => {
          const { buildGumpResponse } = await import('/src/net/outgoing.js');
          const buttonId = Number(window.labInfo.layout.match(/button 167 425 4005 4006 1 0 (\d+)/)?.[1]);
          if (!buttonId) throw Error('Missing chronicle button');
          window.__uo.net.send(buildGumpResponse({ ...window.labInfo, buttonId }));
        });
        await page.waitForFunction(() => window.labInfo.textLines[2]?.startsWith('Chronicle   /'));
        await page.waitForTimeout(1000);
        await page.screenshot({ path: out + '/chapter.png' });
      }
      await page.keyboard.press('Escape');
    }
    await lab.request('poll');
    await lab.request('go', { zone: 'vault', serial: lab.info.players[0].serial });
    await page.waitForFunction(() => window.__uo.world.player.x > 5858);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: out + '/vault.png' });
    assert.deepEqual(errors, []);
    await page.close();
    page = null;
    await checkStaffJoin(browser, lab, vite.httpServer.address().port);
    const tester = await lab.request('invite');
    const guest = await browser.newPage();
    try {
      const mainPanelRequests = [];
      guest.on('request', (request) => {
        if (new URL(request.url()).port === '2596') mainPanelRequests.push(request.resourceType());
      });
      const { ws, admin } = lab.ports;
      const host = 'http://127.0.0.1:' + vite.httpServer.address().port;
      await guest.goto(`${host}/?gmLand=${ws}&gmAdmin=${admin}&tester=1`, { waitUntil: 'commit' });
      assert.equal(await guest.inputValue('#m-account'), '');
      assert(await guest.locator('#m-register').isHidden());
      await guest.fill('#m-account', tester.username);
      await guest.fill('#m-password', tester.password);
      await guest.click('#m-login');
      await guest.waitForSelector('#cs-new');
      assert.deepEqual(mainPanelRequests, []);
      assert.equal((await guest.request.get(`http://127.0.0.1:${admin}/api/auth/me`)).status(), 401);
      console.log('Isolated tester web login and character selection OK');
    } finally {
      await guest.close();
    }
  } catch (e) {
    if (page) {
      console.warn(
        'Client scene',
        await page.evaluate(() => [
          window.__uo?.gc?.scene?.constructor?.name,
          document.body.innerText.slice(0, 200),
        ]),
      );
      await page.screenshot({ path: out + '/client-failed.png' }).catch(() => {});
    }
    throw e;
  } finally {
    await browser?.close();
    await vite.close();
  }
}
