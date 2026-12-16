import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

// Real arrivals on a disposable Trammel shard. Keep the 2D actor and
// server position authoritative. A mobile may turn while being framed.
export async function portraits({ page, visit, face, originals, setClimate, out, openCamera, close }) {
  const pack = originals ? 'originals' : 'classic';
  const dir = path.join(out, 'portraits', pack);
  const filter = process.argv
    .find((arg) => arg.startsWith('--subjects='))
    ?.slice(11)
    ?.split(',');
  const notes = [];
  await mkdir(dir, { recursive: true });
  await visit('gate', null);
  const speak = async (line) => {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(line);
    await chat.press('Enter');
  };
  const go = async (x, y, z) => {
    await speak('[go ' + [x, y, z].join(' '));
    await page.waitForFunction(
      ([x, y]) => {
        const { world } = window.__uo;
        return world.mapId === 1 && world.player?.x === x && world.player?.y === y;
      },
      [x, y],
      { timeout: 10000 },
    );
    await page.waitForTimeout(245);
  };
  const existing = () => page.evaluate(() => Array.from(window.__uo.world.mobiles.keys()));
  const capture = async (name, serial, tilt) => {
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    await setClimate('Day');
    await page.waitForTimeout(340);
    const aim = async () =>
      page.evaluate((serial) => {
        const { world } = window.__uo;
        const subject = world.mobiles.get(serial);
        if (!subject) return;
        const x = subject.x - world.player.x;
        const z = subject.y - world.player.y;
        return { x, z, heading: ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360, dir: subject.direction };
      }, serial);
    const first = await aim();
    assert.ok(first, 'Missing ' + name + ' on entering the camera');
    await face(first.heading, tilt);
    await page.keyboard.press('KeyH');
    await page.mouse.move(2, 2);
    await page.waitForTimeout(280);
    const summary = await page.evaluate(async (serial) => {
      const { world, gc } = window.__uo;
      const { assets } = await import('/src/assets/asset-manager.js');
      const subject = world.mobiles.get(serial);
      const gl = document.querySelector('.uo-diorama canvas').getContext('webgl2');
      const { frames, rigActors } = gc.scene.viewOverlay.diagnostics().graphics;
      return {
        version: assets.graphicsVersion,
        facet: world.mapId,
        frames,
        rigActors,
        glError: gl?.getError(),
        player: [world.player.x, world.player.y, world.player.z],
        actor: subject && [
          subject.body,
          subject.visualKey,
          subject.x,
          subject.y,
          subject.z,
          subject.direction,
        ],
      };
    }, serial);
    assert.ok(summary.actor, 'Lost ' + name);
    assert.equal(summary.facet, 1);
    assert.equal(summary.version, pack);
    assert.equal(summary.glError, 0);
    await page.screenshot({ path: path.join(dir, name + '.png') });
    console.log(pack, name, JSON.stringify(summary));
    notes.push({ name, ...summary });
    await page.keyboard.press('KeyH');
    await close();
  };
  if (!filter || filter.includes('elian')) {
    await speak('[gmland britain');
    const serial = await (
      await page.waitForFunction(() => {
        const { world } = window.__uo;
        return Array.from(world.mobiles.values()).find(
          (m) => m.body === 400 && m.x === 1417 && m.y === 1625 && m.equipment?.has(17),
        )?.serial;
      })
    ).jsonValue();
    await capture('elian', serial, 74);
  }
  for (const [name, body, x, y, z, offset, tilt] of [
    ['orc', 17, 1399, 1626, 28, 2, 34],
    ['troll', 53, 1391, 1626, 30, 2, 8],
    ['gray-goblin', 723, 1429, 1625, 20, 1, 92],
    ['skeleton', 50, 1425, 1626, 20, 2, 44],
    ['zombie', 3, 1416, 1626, 20, 2, 48],
    ['horse', 200, 1435, 1626, 20, 2, 49],
    ['timber-wolf', 225, 1405, 1626, 28, 2, 102],
    ['crimson-dragon', 197, 1407, 1625, 28, 4, -78],
  ]) {
    if (filter && !filter.includes(name)) continue;
    await go(x, y, z);
    const prev = await existing();
    await speak('[spawnmob ' + name);
    const serial = await (
      await page.waitForFunction(
        ([ids, body]) =>
          Array.from(window.__uo.world.mobiles.values()).find(
            (m) => !ids.includes(m.serial) && m.body === body,
          )?.serial,
        [prev, body],
        { timeout: 8500 },
      )
    ).jsonValue();
    await go(x - (name === 'crimson-dragon' ? 3 : 1), y + offset, z);
    await capture(name, serial, tilt);
  }
  assert.ok(notes.length, 'No recognised subjects');
  await writeFile(path.join(dir, 'inspection.json'), JSON.stringify(notes, null, 2) + '\n');
}
