// Run with node tools/audit/diorama-browser.mjs --controls.
import assert from 'node:assert/strict';
import path from 'node:path';
import { zoneFor } from '../../apps/server/src/lab/green-acres.js';

export async function checkControls({ page, visit, setClimate, out, originals }) {
  const view = page.locator('.uo-diorama');
  const chat = view.locator('.uo-chat-input');
  const log = view.locator('.d-chat-log');
  const capture = (name) =>
    page.screenshot({ path: path.join(out, `controls-${name}${originals ? '-originals' : ''}.png`) });
  await visit('gate', null);
  const originalChat = await page.locator('.uo-chat-input').elementHandle();
  await page.keyboard.press('F8');
  await page.locator('.uo-diorama[data-mode=eyes][data-ready=true]').waitFor();
  const camera = await view.elementHandle();
  assert.equal(await view.locator('[data-night],[data-climate],[data-weather]').count(), 0);
  assert.doesNotMatch(await view.locator('.d-help').textContent(), /L Light|B Sky/i);

  // Read the uniforms of this scene's terrain pass. A local override can
  // change the picture without touching the received weather or clock.
  await view.locator('canvas').first().evaluate((canvas) => {
    const gl = canvas.getContext('webgl2');
    const use = gl.useProgram;
    gl.useProgram = function (program) {
      use.call(gl, program);
      if (!program) return;
      const climate = gl.getUniformLocation(program, 'climate');
      const night = gl.getUniformLocation(program, 'night');
      if (!climate || !night) return;
      window.readSky = () => [gl.getUniform(program, night), ...gl.getUniform(program, climate)];
      delete gl.useProgram;
    };
  });
  await setClimate('Snow');
  await page.waitForFunction(() => window.readSky?.()[2] > 0);
  const snow = await page.evaluate(() => window.readSky());
  for (const key of ['KeyB', 'KeyL']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => window.readSky()), snow, key + ' changed the local sky');
  }
  await setClimate('Night');
  await page.waitForFunction(() => window.readSky()[0] > 0.5 && window.readSky()[2] === 0);
  await setClimate('Day');
  await page.waitForFunction(() => window.readSky()[0] < 0.5);
  await page.evaluate(() => {
    delete window.readSky;
  });

  const focus = async (key, prefix = '') => {
    await page.keyboard.press(key);
    await page.locator('.uo-diorama .uo-chat-input:focus').waitFor({ timeout: 3500 });
    assert.equal(await chat.inputValue(), prefix);
  };
  const state = () =>
    view.evaluate((el) => {
      const { world } = window.__uo;
      return {
        pos: [world.player.x, world.player.y, world.player.z],
        mode: el.dataset.mode,
        war: el.dataset.war,
        clean: el.classList.contains('clean'),
        spell: el.querySelector('.d-grimoire select')?.value,
      };
    });
  const start = await state();
  await focus('Enter');
  await page.keyboard.press('F8');
  assert.equal(await chat.evaluate((input) => input === document.activeElement), true);
  const speech = 'Watch for the first snow over Moonwell. Meet at the market at dusk.';
  await page.keyboard.type(speech, { delay: 50 });
  assert.equal(await chat.inputValue(), speech);
  assert.deepEqual(await state(), start, 'Typing activated a camera, movement or deck shortcut');
  await page.keyboard.press('Enter');
  await log.filter({ hasText: speech }).waitFor({ timeout: 6000 });
  assert.deepEqual(await state(), start);
  await capture('chat');

  // Travel in both views using live speech packets. A bare [gmland opens a
  // modal gump, so specify a district to keep the 3D camera in the world.
  for (const [mode, id] of [
    ['eyes', 'market'],
    ['orbit', 'gate'],
  ]) {
    if (mode === 'orbit') await page.keyboard.press('KeyF');
    if (mode === 'eyes') await focus('Enter');
    else await focus('[', '[');
    await page.keyboard.type((mode === 'eyes' ? '[' : '') + 'gmland ' + id);
    assert.equal(await chat.inputValue(), '[gmland ' + id);
    if (mode === 'eyes') await capture('editor');
    await page.keyboard.press('Enter');
    const { map, x, y } = zoneFor(id);
    await page.waitForFunction(
      ({ mode, map, x, y }) => {
        const { player } = window.__uo.world;
        const data = document.querySelector('.uo-diorama')?.dataset;
        return (
          player.x === x &&
          player.y === y &&
          data?.mode === mode &&
          data.ready === 'true' &&
          data.origin === [map, x, y].join(',')
        );
      },
      { mode, map, x, y },
    );
    assert.equal(await camera.evaluate((el) => el.isConnected), true, 'Travel replaced the active view');
  }
  await focus('/', '/');
  await page.keyboard.type('cancel this line');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.activeElement?.matches('.uo-chat-input'));
  await focus('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await camera.evaluate((el) => el.isConnected), true);
  assert.doesNotMatch(await log.textContent(), /cancel this line/);
  await page.keyboard.press('F8');
  await view.waitFor({ state: 'detached', timeout: 5000 });
  assert.equal(await page.evaluate(() => !!window.__uo.gc.scene.opaqueView), false);
  assert.equal(await originalChat.evaluate((el) => el.isConnected), true, 'Missing chat after return to 2D');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  assert.equal(await originalChat.inputValue(), '[gmland gate', 'Sent history should survive the handoff');
  await page.keyboard.press('Escape');

  await page.keyboard.press('F8');
  await page.waitForFunction(() => {
    const root = document.querySelector('.uo-diorama');
    return root?.dataset.passage === 'in' && Number(root.style.getPropertyValue('--d-view')) > 0;
  });
  await page.keyboard.press('F8');
  await view.waitFor({ state: 'detached', timeout: 5000 });
  assert.equal(await page.evaluate(() => !!window.__uo.gc.scene.opaqueView), false);
  assert.equal(await page.locator('#dom-ui .uo-chat-input').count(), 1);
  console.log('F8, early reversal, shard climate, chat, input isolation and travel in both 3D views OK.');
}

export async function checkChatGump(page) {
  await page.keyboard.press('F8');
  const view = page.locator('.uo-diorama');
  await page.locator('.uo-diorama[data-mode=eyes][data-ready=true]').waitFor();
  await view.locator('[data-chat]').click();
  await view.locator('.uo-chat-input').fill('[gmland');
  await view.locator('button[type=submit]').click();
  await page.locator('.d-window-hit:visible').first().waitFor({ timeout: 8000 });
  await page.waitForFunction(() =>
    window.__uo.gc.scene._ui.gumps.some((g) => g.isServerLayout && g.gumpSerial === 0x474d4c42),
  );
  assert.equal(await view.count(), 1);
  assert.equal(await page.locator('.d-window-host').count(), 1);
  await page.keyboard.press('Escape');
  await page.locator('.d-window-hit:visible').first().waitFor({ state: 'hidden', timeout: 5000 });
  assert.equal(await view.count(), 1);
  await page.keyboard.press('F8');
  await view.waitFor({ state: 'detached', timeout: 5000 });
  assert.equal(await page.locator('#dom-ui .uo-chat-input').count(), 1);
  console.log('GM Land stays in 3D, Escape closes the gump and F8 restores chat in 2D.');
}
