import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

// A real GM Land login, negotiated snapshots, speech commands, gump clicks
// and the normal 2D / 3D presentation. No local scene or time overrides.
export async function living({ page, face, originals, setClimate, out, openCamera, close }) {
  const dir = path.join(out, 'living', originals ? 'originals' : 'classic');
  await mkdir(dir, { recursive: true });
  const shot = async (name) => {
    await page.mouse.move(2, 2);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(dir, name + '.png') });
    console.log(
      '[living]',
      name,
      await page.evaluate(() => {
        const { world } = window.__uo,
          scene = world.nodeUOLiving;
        const s = scene?.sites[0];
        return [
          s?.phase,
          s?.spell,
          s?.health,
          scene?.residents.map((r) => {
            const m = world.mobiles.get(r.serial);
            return [r.activity, m?.body, m?.hue, m?.equipment?.size];
          }),
        ];
      }),
    );
  };
  const chat = async (line) => {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(line);
    await chat.press('Enter');
  };
  const menu = async (label, index = 0) => {
    const info = await page.waitForFunction(
      ([s, n]) => {
        const g = window.__uo.gc.scene._ui.findGump((g) => g.gumpSerial === 0x59415244);
        if (!g || g.children.some((c) => c._shimmer)) return false;
        const active = g.children.filter((c) => c._rawText === s)[n];
        if (!active) return false;
        const pos = active.node.getBounds();
        const b = g.children
          .filter((c) => c.normalGumpId && c._sprite)
          .map((c) => {
            const { x, y, width: w, height: h } = c.node.getBounds();
            return { id: c.buttonId, x, y, w, h };
          })
          .find((v) => v.x < pos.x && pos.x - v.x < 76 && Math.abs(v.y - pos.y) < 12);
        if (!b) return false;
        return { id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 };
      },
      [label, index],
      { timeout: 10000 },
    );
    return info.jsonValue();
  };
  const click = async (label, index = 0) => {
    const { id, x, y } = await menu(label, index);
    await page.mouse.click(x, y);
    await page.waitForFunction(
      (id) => {
        const g = window.__uo.gc.scene._ui.findGump((g) => g.gumpSerial === 0x59415244);
        return g && !g.children.some((c) => c.buttonId === id);
      },
      id,
      { timeout: 8000 },
    );
    await page.waitForTimeout(360);
  };
  const dismiss = async () => {
    const rect = await menu('Refresh');
    await page.mouse.click(rect.x - 50, rect.y, { button: 'right' });
    await page.waitForFunction(
      () => !window.__uo.gc.scene._ui.findGump((g) => g.gumpSerial === 0x59415244),
      null,
      { timeout: 5000 },
    );
  };
  const match = async (phase, spell) => {
    await page.waitForFunction(
      ([phase, spell]) => {
        const s = window.__uo.world.nodeUOLiving?.sites?.find((s) => s.id === 'moonwell');
        return s && s.parts.length === 8 && s.phase === phase && s.spell === spell;
      },
      [phase, spell],
      { timeout: 12000 },
    );
  };
  const eyes = async (name, climate = 'Night') => {
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    await face(0, 40);
    await setClimate(climate);
    await page.keyboard.press('KeyH');
    await page.waitForTimeout(800);
    await shot(name);
    assert.equal(
      await page.evaluate(() => document.querySelector('.uo-diorama canvas').getContext('webgl2').getError()),
      0,
    );
    await page.keyboard.press('KeyH');
    await close();
  };
  try {
    await page.waitForFunction(() => window.__uo.net.supportsNodeUO('world.living'), null, {
      timeout: 12000,
    });
    await chat('[gmland living');
    await match('whole', '');
    await page.waitForFunction(() => window.__uo.world.nodeUOLiving.residents.length === 3, null, {
      timeout: 12000,
    });
    await menu('Residents');
    await page.waitForTimeout(1400);
    await shot('court');
    await click('Residents');
    await click('Work');
    await click('Refresh');
    await shot('residents');
    await click('Magic');
    await click('Try', 4);
    await match('whole', 'sanctuary');
    await shot('runes');
    await dismiss();
    await eyes('sanctuary');
    await chat('[living');
    await click('Reset practice yard');
    await click('Start a fire');
    await click('Light the forge fire');
    await match('burning', '');
    await dismiss();
    await eyes('fire');
    await chat('[living');
    await click('Douse fire');
    await match('damaged', '');
    await click('Supply timber');
    await match('rebuilding', '');
    await click('Chronicle');
    await shot('chronicle');
  } catch (e) {
    await shot('failure');
    console.log(
      JSON.stringify(
        await page.evaluate(() => {
          const { gc, world, net } = window.__uo;
          return [
            net.supportsNodeUO('world.living'),
            world.player.x,
            world.player.y,
            world.nodeUOLiving,
            gc.scene._ui.gumps.map((g) => ({
              serial: g.gumpSerial,
              labels: g.children
                .filter((c) => c._rawText)
                .map((c) => c._rawText)
                .slice(-12),
            })),
          ];
        }),
      ),
    );
    throw e;
  }
}
