import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

// Measure the eye actually sent to WebGL and record only the 3D canvas,
// never the login screen, system UI, audio or the player's desktop.
export async function stride({ page, visit, face, frame, originals, setClimate, out }) {
  await visit('gate', null);
  const title = (originals ? 'originals-' : 'classic-') + 'walk';
  await page.evaluate(async () => {
    const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
    window.__uo.net.send(buildUnicodeSpeech('[go 1406 1626 28'));
    const proto = window.WebGL2RenderingContext.prototype;
    const get = proto.getUniformLocation,
      send = proto.uniform3fv;
    const eyes = new WeakSet();
    window.motionSamples = [];
    proto.getUniformLocation = function (p, n) {
      const loc = get.call(this, p, n);
      if (loc && n === 'eye' && this.canvas.closest('.uo-diorama')) eyes.add(loc);
      return loc;
    };
    proto.uniform3fv = function (loc, value, ...args) {
      if (eyes.has(loc)) {
        const last = window.motionSamples.at(-1),
          now = performance.now();
        if (!last || now - last[0] > 4) window.motionSamples.push([now, value[0], value[1], value[2]]);
      }
      return send.call(this, loc, value, ...args);
    };
  });
  await page.waitForFunction(() => window.__uo.world.player.x === 1406);
  await page.waitForTimeout(1250);
  await page.keyboard.press('F8');
  await page.locator('.uo-diorama[data-ready=true]').waitFor();
  await setClimate('Day');
  await face(270, 43);
  await page.waitForTimeout(520);
  const finish = await recordCanvas(page, path.join(out, title + '.webm'));
  await traverse(page, frame, title);
  await finish();
  console.log('Saved', title, 'walk, run and shoulder camera.');
}

export async function recordCanvas(page, destination, selector = '.uo-diorama > canvas') {
  await page.evaluate((selector) => {
    const canvas = document.querySelector(selector);
    const capture = canvas.captureStream(30);
    const rec = new window.MediaRecorder(capture, {
      mimeType: 'video/webm;codecs=vp8',
      videoBitsPerSecond: 6500000,
    });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    window.finishFilm = () =>
      new Promise((resolve) => {
        rec.onstop = () => {
          capture.getTracks().forEach((t) => t.stop());
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
        };
        rec.stop();
      });
    rec.start(500);
  }, selector);
  return async () => {
    const film = await page.evaluate(() => window.finishFilm());
    await writeFile(destination, Buffer.from(film, 'base64'));
  };
}

async function traverse(page, frame, title) {
  await page.evaluate(() => {
    window.motionSamples = [];
  });
  const forward = async (target, run = false) => {
    if (run) await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    try {
      await page.waitForFunction((x) => window.__uo.world.player.x <= x, target, { timeout: 13000 });
    } finally {
      await page.keyboard.up('w');
      if (run) await page.keyboard.up('Shift');
    }
    await page.waitForTimeout(900);
  };
  await forward(1400);
  const walk = await page.evaluate(() => window.motionSamples);
  const range = (samples, axis) =>
    Math.max(...samples.map((i) => i[axis])) - Math.min(...samples.map((i) => i[axis]));
  console.log('Walk', walk.length, 'vertical', range(walk, 2), 'lateral', range(walk, 3));
  assert.ok(walk.length > 20);
  assert.ok(range(walk, 3) > 0.025 && range(walk, 3) < 0.1);
  assert.ok(range(walk.slice(-5), 3) < 0.012, 'The camera should settle at rest');
  await forward(1395, true);
  await page.keyboard.press('t');
  await forward(1387, true);
  await frame(title + '-shoulder');
}
