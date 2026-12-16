import path from 'node:path';
import assert from 'node:assert/strict';
export async function auroraScenes({ page, visit, lab, shot, go, view, direct, dir }) {
  const send = async (line) => {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(line);
    await chat.press('Enter');
    await page.waitForTimeout(600);
  };
  const click = async (i) => {
    await page.mouse.click(96 + (i % 2) * 315, 446 + Math.floor(i / 2) * 42);
    await page.waitForTimeout(610);
  };
  const phase = async (n) =>
    page.waitForFunction(
      (n) => {
        const w = window.__uo.world;
        return (
          w.aurora?.phase === n && w.aurora.stones.every((s) => w.items.get(s.serial)?.itemId === 0x2fe6)
        );
      },
      n,
      { timeout: 15500 },
    );
  try {
    await visit('gate', null);
    await lab.request('climate', { hour: 0, weather: 254, intensity: 0 });
    await send('[gmland aurora');
    await phase(0);
    await go(3994, 180);
    await shot('quiet-2d');
    await go(3994, 183);
    await view('quiet-3d', 354, -56);
    await go(3994, 180);
    await send('[aurora');
    await click(4);
    await shot('score');
    for (let i = 0; i < 3; i++) {
      for (const n of [2, 1, 0, 2, 0].slice(0, 3 + i)) await click(n);
      const status = await direct('status');
      console.log('score', status.aurora);
      assert.equal(status.aurora.phase, i + 1);
      await phase(i + 1);
    }
    await click(0);
    await shot('shard');
    await page.mouse.click(240, 253, { button: 'right' });
    await shot('song-2d');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await shot('still-2d');
    await page.waitForFunction(() => window.__uo.gc.scene._terrainAtmosphere.polar?.time === 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await go(3994, 183);
    await view('song-3d', 354, -56);
    await view('circle-3d', 3, 8);
    await go(3994, 175);
    await view('sky-3d', 354, -68);
    await go(3991, 179);
    await view('coast-3d', 320, -36);
    await page.evaluate(() => window.__uo.gc.scene._zoomField(-1));
    await shot('coast-2d');
    await direct('stop');
    await page.waitForFunction(() => !window.__uo.world.aurora);
  } catch (e) {
    console.log(
      'state',
      await page.evaluate(() => {
        const w = window.__uo.world;
        return { p: [w.player.x, w.player.y], a: w.aurora };
      }),
    );
    await page.screenshot({ path: path.join(dir, 'failed.png') });
    throw e;
  }
}
