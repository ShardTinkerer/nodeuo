import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

// A private GM Land session supplies the map, actors, equipment and camera.
// Replay decoded visual events to compare identical timing and viewpoints.
// No direct actor mutation, simulated combat results or shard-side spells.
export async function actors({ page, visit, face, originals, setClimate, out, openCamera, close }) {
  const pack = originals ? 'originals' : 'classic';
  const dir = path.join(out, 'actors', pack);
  await mkdir(dir, { recursive: true });
  const shots = [];
  const capture = async (name) => {
    const info = await page.evaluate(() => {
      const view = document.querySelector('.uo-diorama');
      const gl = view.querySelector('canvas').getContext('webgl2');
      const stats = window.__uo.gc.scene.viewOverlay.diagnostics().graphics;
      return {
        motion: view.dataset.motion,
        effects: view.dataset.fx === 'true',
        error: gl.getError(),
        frames: stats.frames,
      };
    });
    await page.screenshot({ path: path.join(dir, name + '.png') });
    assert.equal(info.error, 0);
    shots.push({ name, ...info });
    console.log(pack, name, JSON.stringify(info));
    return info;
  };
  await visit('gate', null);
  const chat = page.locator('.uo-chat-input');
  await chat.fill('[gmland britain');
  await chat.press('Enter');
  const witness = await (
    await page.waitForFunction(
      () => {
        const { world } = window.__uo;
        if (world.mapId !== 1 || world.player.x !== 1418 || world.player.y !== 1626) return;
        const people = [...world.mobiles.values()];
        return people.find((m) => m.x === 1417 && m.y === 1625 && m.body === 400 && m.equipment?.has(17))
          ?.serial;
      },
      null,
      { timeout: 16000 },
    )
  ).jsonValue();
  await openCamera('[fps');
  await page.locator('.uo-diorama[data-materials]').waitFor();
  await setClimate('Day');
  await face(315, 93);
  await page.keyboard.press('KeyH');
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1400);
  await capture('elian');
  const replay = (type, name) =>
    page.evaluate(
      async ({ type, name, witness }) => {
        const { bus } = await import('/src/core/event-bus.js');
        const { world } = window.__uo;
        const serial = world.player.serial;
        if (type === 'voice')
          bus.emit('message:overhead', { serial: witness, text: 'The lamp will shine again.' });
        if (type === 'gesture') bus.emit('anim:custom', { serial, action: name });
        if (type === 'school') {
          bus.emit('diorama:spell', { id: name });
          bus.emit('anim:custom', { serial, action: 16 });
        }
        if (type === 'bolt')
          bus.emit('fx:graphic', {
            type: 0,
            sourceSerial: serial,
            targetSerial: witness,
            graphic: 0x36d4,
            duration: 12,
            speed: 5,
          });
        if (type === 'custom')
          bus.emit('fx:graphic', {
            type: 3,
            sourceSerial: witness,
            graphic: 0x373a,
            hue: 1154,
            renderMode: 3,
            duration: 26,
            speed: 5,
          });
      },
      { type, name, witness },
    );
  await replay('voice');
  await page.waitForTimeout(360);
  await capture('speech-replay');
  await face(45, 0);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(900);
  await capture('ida');
  await face(315, -2);
  await page.mouse.move(2, 2);
  await setClimate('Sunset');
  await page.waitForTimeout(930);
  await replay('custom');
  await page.waitForTimeout(438);
  assert.ok((await capture('custom-vortex-replay')).effects);
  await page.waitForTimeout(1160);
  await replay('gesture', 'block');
  await page.waitForTimeout(134);
  await capture('block-replay');
  await page.waitForTimeout(450);
  await replay('gesture', 'attackUnarmed');
  await page.waitForTimeout(185);
  await capture('reach-replay');
  await page.waitForTimeout(620);
  // Step out along the actual road. A longer flight separates the caster's
  // seal, trail and contact and exercises a new, streamed map origin.
  await page.evaluate(async () => {
    const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
    window.__uo.net.send(buildUnicodeSpeech('[go 1418 1629 20'));
  });
  await page.waitForFunction(
    () => window.__uo.world.player.x === 1418 && window.__uo.world.player.y === 1629,
    null,
    { timeout: 4900 },
  );
  await page.waitForTimeout(970);
  await face(346, -52);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(650);
  await capture('court');
  await page.evaluate(() => {
    const view = document.querySelector('.uo-diorama');
    const times = [];
    let prev, frame;
    function tick(now) {
      const { frames } = window.__uo.gc.scene.viewOverlay.diagnostics().graphics;
      if (view.dataset.motion && frame !== frames) {
        if (prev) times.push(now - prev);
        prev = now;
      } else if (!view.dataset.motion) prev = undefined;
      frame = frames;
      if (window.collectActorFrames) requestAnimationFrame(tick);
    }
    window.collectActorFrames = () => {
      delete window.collectActorFrames;
      return times;
    };
    requestAnimationFrame(tick);
  });
  for (const [id, school] of [
    [18, 'magery'],
    [101, 'necromancy'],
    [201, 'chivalry'],
    [601, 'spellweaving'],
    [678, 'mysticism'],
  ]) {
    await replay('school', id);
    await page.waitForTimeout(507);
    const held = await capture(school + '-hands-replay');
    assert.equal(held.motion, 'cast');
    assert.equal(held.effects, false);
    await replay('bolt');
    await page.waitForTimeout(245);
    assert.ok((await capture(school + '-flight-replay')).effects);
    await page.waitForTimeout(870);
  }
  const intervals = (await page.evaluate(() => window.collectActorFrames())).sort((a, b) => a - b);
  assert.ok(intervals.length > 5, 'Missing rendered hand animation');
  const timing = {
    frames: intervals.length,
    medianMs: intervals[Math.floor(intervals.length * 0.5)],
    p95Ms: intervals[Math.floor(intervals.length * 0.95)],
  };
  console.log('Rendered gestures', timing);
  await page.keyboard.press('KeyH');
  await close();
  await writeFile(path.join(dir, 'summary.json'), JSON.stringify({ pack, shots, timing }, null, 2) + '\n');
}
