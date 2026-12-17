import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
export async function huntScenes({ page, visit, face, lab, originals, out, openCamera, close }) {
  const pack = originals ? 'originals' : 'classic';
  const dir = path.join(out, '..', 'hunt', pack);
  await mkdir(dir, { recursive: true });
  const shot = async (label) => page.screenshot({ path: path.join(dir, label + '.png') });
  const send = async (op) =>
    page.evaluate(async (text) => {
      const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
      window.__uo.net.send(buildUnicodeSpeech('[gmland hunt ' + text));
    }, op);
  const snapshot = () =>
    page.evaluate(() => {
      const { gc, world: w, net } = window.__uo,
        scene = gc.scene;
      const fx = scene.viewOverlay?.diagnostics?.()?.graphics;
      return {
        actor: [w.player.x, w.player.y, w.player.z, w.player.hp, w.player.name, w.player.hidden],
        support: net.supportsNodeUO?.('combat.telegraphs'),
        signals: w.combatTelegraphs?.map((r) => [r.shape, r.sourceSerial]),
        units: [...w.mobiles.values()]
          .filter((m) => m !== w.player && Math.abs(m.x - w.player.x) < 9 && Math.abs(m.y - w.player.y) < 9)
          .map((m) => [m.serial, m.body, m.x, m.y, m.dead, m.hp]),
        count: fx ? fx.combatCues : scene._terrainAtmosphere?.combat?.used,
        casting: fx?.castCues,
        text: document.body.innerText.slice(-490),
      };
    });
  const report = async (ids) => {
    const ai = [];
    for (const id of ids) {
      const { npc } = await lab.request('inspect', { serial: id });
      ai.push([npc.kind, npc.behavior, npc.ticks, npc.target, npc.lastError, npc.mana, npc.x, npc.y]);
      assert.ok(npc.ticks > 0 && !npc.lastError && npc.target === 'Alwen', JSON.stringify(npc));
    }
    console.log('traces', ai);
    return ai;
  };
  const cue = async (mode, count) =>
    page.waitForFunction(
      ({ mode, count }) => {
        const { gc, world: w } = window.__uo,
          scene = gc.scene;
        const drawn =
          mode === '3d'
            ? scene.viewOverlay.diagnostics()?.graphics?.combatCues
            : scene._terrainAtmosphere?.combat?.used;
        return drawn >= count && w.combatTelegraphs?.filter((r) => r.shape === 'focus').length >= count;
      },
      { mode, count },
      { timeout: 5800 },
    );
  const stop = async () => {
    await send('stop');
    await page.waitForFunction(() => !window.__uo.world.combatTelegraphs?.length);
    await page.waitForTimeout(500);
  };
  let cpu;
  try {
    await page.evaluate(async () => {
      const { profile } = await import('/src/managers/profile-manager.js');
      profile.set('ui.diorama', { quality: 'high' });
      profile.set('graphics.atmosphereProfile', 'cinematic');
      profile.set('video.enhanced2D', true);
      const { bus } = await import('/src/core/event-bus.js');
      bus.on('combat:telegraphs', (p) => console.log('[3D] combat cues', p.cursor, p.telegraphs?.length));
      window.__uo.net.ws.addEventListener('message', ({ data }) => {
        if (typeof data === 'string' && data.includes('focus.')) {
          const start = Number(data.match(/"startsAt":(\d+)/)?.[1]);
          console.log('[3D] focus packet age (ms)', Date.now() - start);
        }
      });
    });
    await visit('gate', null);
    await lab.request('climate', { hour: 17, weather: 254, intensity: 0 });
    const installed = await page.evaluate(
      async () => (await import('/src/assets/asset-manager.js')).assets.graphicsVersion,
    );
    assert.equal(installed, pack);
    await lab.request('stats', {
      serial: await page.evaluate(() => window.__uo.world.player.serial),
      str: 400,
      dex: 50,
      int: 50,
      skill: '',
    });
    await send('');
    await page.waitForTimeout(900);
    await shot('menu');
    await page.mouse.click(601, 289);
    await page.waitForFunction(() => window.__uo.world.player.x === 5718, undefined, { timeout: 5500 });
    await page.waitForTimeout(1860);
    const initial = await snapshot();
    console.log('melee', initial);
    const orc = initial.units.find(([, body]) => body === 17);
    assert.ok(orc, 'Expected the live orc');
    const [trace] = await report([orc[0]]);
    assert.ok(trace[7] > 1151, 'The orc must approach');
    await stop();
    await page.evaluate(() => {
      const scene = window.__uo.gc.scene;
      scene._zoomField(1);
    });
    await page.mouse.move(3, 3);
    await page.waitForTimeout(900);
    await send('patrol');
    await cue('2d', 3);
    await page.waitForTimeout(270);
    await shot('patrol-2d');
    let info = await snapshot();
    console.log('patrol', info);
    const traces = await report(info.units.map((m) => m[0]));
    assert.deepEqual(traces.map((t) => t[1]).sort(), ['aggressive', 'archer', 'mage']);
    await send('read');
    await page.waitForTimeout(600);
    await shot('read-2d');
    await stop();
    await lab.request('heal', { serial: await page.evaluate(() => window.__uo.world.player.serial) });
    await page.evaluate(() => {
      if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
        const watch = new globalThis.PerformanceObserver((list) => {
          for (const row of list.getEntries())
            if (row.duration >= 500) console.log('[3D] long task (ms)', Math.round(row.duration));
        });
        watch.observe({ type: 'longtask' });
      }
    });
    if (process.argv.includes('--profile')) {
      cpu = await page.context().newCDPSession(page);
      await cpu.send('Profiler.enable');
      await cpu.send('Profiler.setSamplingInterval', { interval: 2500 });
      await cpu.send('Profiler.start');
    }
    await openCamera('[fps');
    await face(0, 39);
    await page.keyboard.press('KeyH');
    await page.waitForTimeout(1000);
    await shot('arena-3d');
    for (const kind of ['patrol', 'pack']) {
      // Wait until the incoming camera and any pending texture uploads have
      // actually produced frames. A fixed delay can expire on a busy GPU.
      await page.evaluate(async () => {
        let last = performance.now(),
          steady = 0;
        for (let i = 0; i < 36 && steady < 5; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const current = performance.now();
          if (current - last > 240) console.log('[3D] delayed frame (ms)', Math.round(current - last));
          steady = current - last < 240 ? steady + 1 : 0;
          last = current;
        }
      });
      // The adaptive renderer caps simultaneous markers at two in compact mode.
      // Read the live drawing buffer in the same frame, before the next clear.
      const { png, visible } = await page.evaluate(async (name) => {
        const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
        return new Promise((resolve, reject) => {
          const canvas = document.querySelector('[aria-label="3D world"] canvas');
          const started = performance.now();
          function capture() {
            const { gc, world } = window.__uo;
            const visible = gc.scene.viewOverlay.diagnostics()?.graphics?.combatCues;
            if (visible >= 2 && world.combatTelegraphs?.filter((r) => r.shape === 'focus').length >= 3) {
              const png = canvas.toDataURL('image/png');
              if (png.length > 120000) return resolve({ png, visible });
            }
            if (performance.now() - started > 12000) return reject(new Error('Missing live encounter cues'));
            requestAnimationFrame(capture);
          }
          requestAnimationFrame(capture);
          window.__uo.net.send(buildUnicodeSpeech('[gmland hunt ' + name));
        });
      }, kind);
      console.log('live markers', kind, visible);
      await writeFile(path.join(dir, kind + '-3d.png'), Buffer.from(png.split(',')[1], 'base64'));
      info = await snapshot();
      console.log(kind, info);
      await report(info.units.map((m) => m[0]));
      if (kind === 'pack') {
        await page.waitForTimeout(4100);
        const melee = await report(info.units.map((m) => m[0]));
        assert.equal(
          new Set(melee.map((t) => t[6] + ',' + t[7])).size,
          3,
          'Wolf pack should spread out around the player',
        );
        assert.ok(
          melee.every((t) => Math.max(Math.abs(t[6] - 5718), Math.abs(t[7] - 1157)) === 1),
          'All three wolves should be in reach',
        );
        await page.keyboard.press('KeyT');
        await page.waitForSelector('.uo-diorama[data-shoulder="true"]');
        await face(0, 84);
        await page.waitForTimeout(600);
        await shot('flanks-3d');
      }
      await stop();
    }
    await page.keyboard.press('KeyH');
    await close();
    await send('pack');
    await cue('2d', 3);
    await page.waitForTimeout(250);
    await shot('pack-2d');
    await stop();
    console.log('encounters verified', pack);
  } catch (e) {
    const details = await snapshot();
    console.log(details);
    for (const [serial] of details.units) {
      const { npc } = await lab.request('inspect', { serial });
      if (npc)
        console.log('diagnosis', npc.kind, npc.behavior, npc.ticks, npc.target, npc.lastError, npc.x, npc.y);
    }
    await shot('failed');
    throw e;
  } finally {
    if (cpu) {
      const { profile } = await cpu.send('Profiler.stop');
      const parent = new Map(),
        nodes = new Map();
      for (const row of profile.nodes) {
        nodes.set(row.id, row);
        for (const child of row.children || []) parent.set(child, row);
      }
      const totals = new Map();
      for (const [i, id] of profile.samples.entries()) {
        const node = nodes.get(id);
        const chain = [];
        for (let row = node; row && chain.length < 5; row = parent.get(row.id)) {
          const f = row.callFrame;
          const file = f.url.split('?')[0].split('/').pop();
          chain.push(
            [f.functionName || '<anon>', file?.endsWith('.js') ? file : '', f.lineNumber + 1].join(':'),
          );
        }
        const key = chain.join('  ');
        totals.set(key, (totals.get(key) || 0) + profile.timeDeltas[i]);
      }
      for (const [key, n] of [...totals].sort((a, b) => b[1] - a[1]).slice(0, 14))
        console.log('profile-ms', Math.round(n / 1000), key);
      await cpu.detach();
    }
  }
}
