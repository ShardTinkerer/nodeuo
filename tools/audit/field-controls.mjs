import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

export async function checkWorkspace(page, shot) {
  const panel = page.locator('.uo-field');
  const press = (name) => panel.getByRole('button', { name, exact: true }).click();
  await page.evaluate(async () => {
    const { profile } = await import('/src/managers/profile-manager.js');
    profile.set('experimental.useStandardSkillsGump', true);
    const { bus } = await import('/src/core/event-bus.js');
    for (const kind of ['skills', 'status']) bus.emit('macro:gump', { kind });
  });
  await page.waitForFunction(() => window.__uo.gc.scene._ui.gumps.some((g) => g.type === 'skills'));
  await page.keyboard.press('Alt+Shift+Digit2');
  await press('View');
  await press('Pixel perfect · 1–4×');
  await press('Large');
  await press('Windows');
  await press('Nightfall');
  await press('Combat');
  const positions = () =>
    page.evaluate(() => {
      const desk = window.__uo.gc.scene._field.windows;
      return desk.ui.gumps
        .filter((g) => ['skills', 'status'].includes(g.type))
        .map((g) => ({
          type: g.type,
          x: g.x,
          y: g.y,
          w: g.width * (g.contentScale || 1),
          h: g.height * (g.contentScale || 1),
          finish: g._bg?._fieldMode,
        }));
    });
  const start = await positions();
  console.log('Window preset', start);
  assert.equal(start.length, 2);
  assert.equal(start.find((g) => g.type === 'skills').finish, 'night');
  const [a, b] = start;
  assert(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  const overlap = await page.evaluate(() => {
    const ui = window.__uo.gc.scene._ui;
    for (const n of document.querySelectorAll('.uo-game-panel, #uo-cmd-panel')) {
      const box = n.getBoundingClientRect();
      if (!box.width || !box.height || window.getComputedStyle(n).visibility === 'hidden') continue;
      for (const g of ui.gumps.filter((g) => ['skills', 'status'].includes(g.type))) {
        const x = g.x * ui.scale,
          y = g.y * ui.scale;
        if (
          x < box.right &&
          y < box.bottom &&
          x + g.width * ui.scale > box.left &&
          y + g.height * ui.scale > box.top
        )
          return n.className;
      }
    }
    return null;
  });
  assert.equal(overlap, null);
  await panel.getByLabel('Layout name').fill('Patrol');
  await press('Save layout');
  await press('Workshop');
  await press('Restore');
  assert.deepEqual(await positions(), start);
  await shot('window-presets');
  await press('Close');
  await page.waitForTimeout(300);
  await shot('nightfall');
  await page.evaluate(() => {
    const scene = window.__uo.gc.scene;
    for (const g of [...scene._ui.gumps])
      if (['skills', 'status'].includes(g.type)) scene._ui.removeGump(g);
    scene._zoomField(1);
  });
  await page.waitForFunction(() => window.__uo.gc.scene._field.camera.zoom === 2);
  await page.waitForTimeout(320);
  assert(await page.evaluate(() => Number.isInteger(window.__uo.gc.app.renderer.resolution)));
  await shot('pixel-2x');
  const fontPx = await page.evaluate(() => {
    const { world, gc } = window.__uo;
    const field = gc.scene._field;
    const tag = gc.scene._mobiles.sprites.get(world.player.serial)._label;
    const size = tag.style.fontSize * tag.scale.y * field.camera.zoom;
    gc.scene._zoomField(-1);
    return size;
  });
  assert(fontPx > 16 && fontPx < 26);
  await page.keyboard.press('Alt+Shift+Digit2');
  await press('View');
  await press('Smooth');
  await press('Adaptive');
  await press('Close');
  return { start, fontPx };
}

export async function checkLiveCast(page) {
  const result = await page.evaluate(async () => {
    const { macroManager } = await import('/src/managers/macro-manager.js');
    const { targetManager } = await import('/src/managers/target-manager.js');
    const { bus } = await import('/src/core/event-bus.js');
    const { world, gc } = window.__uo,
      magic = gc.scene._field.magic;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => done('No Heal release received'), 9300);
      let aimed = false;
      const off = [
        bus.on('target:active', () => {
          if (!magic.cast?.cursor || magic.cast.id !== 4) return;
          aimed = true;
          targetManager.pickSelf(world.player.serial);
        }),
        bus.on('fx:graphic', (e) => {
          if (e.graphic !== 0x376a || !aimed) return;
          done(null, { school: magic.release.get(e), phase: magic.cast?.phase, aimed, graphic: e.graphic });
        }),
      ];
      function done(error, result) {
        clearTimeout(timer);
        for (const unsubscribe of off) unsubscribe();
        if (error) reject(Error(error));
        else resolve(result);
      }
      macroManager.run([{ kind: 'cast', arg: 'Heal' }]);
    });
  });
  console.log('Shard macro cast', result);
  assert.equal(result.phase, 'release');
  assert.equal(result.school, 'Magery');
  return result;
}

// Inject only decoded event fixtures. No client command is sent and no
// player, mana, combat, NPC or shard state is changed by the probe.
export async function checkSchool(page, out) {
  await page.mouse.move(898, 401);
  const { images, ...result } = await page.evaluate(async () => {
    const { gc, world } = window.__uo;
    const { bus } = await import('/src/core/event-bus.js');
    const { targetManager } = await import('/src/managers/target-manager.js');
    const { profile } = await import('/src/managers/profile-manager.js');
    const { clientPerformanceGovernor: g } = await import('/src/shared/runtime-governor.js');
    const { assets } = await import('/src/assets/asset-manager.js');
    const graphic = 0x36d4;
    await assets.staticTexture(assets.currentAnimatedGraphic?.(graphic, 0) ?? graphic);
    const scene = gc.scene,
      magic = scene._field.magic;
    const before = g.level,
      quality = profile.get('graphics.effectsQuality');
    const p = world.player;
    const images = {};
    const draw = (name) => {
      gc.app.renderer.render({ container: gc.app.stage });
      images[name] = gc.app.canvas.toDataURL('image/png').split(',')[1];
    };
    if (targetManager.active) throw Error('An actual cursor is open');
    try {
      g.level = 'nominal';
      profile.set('graphics.effectsQuality', 'high');
      bus.emit('diorama:spell', { id: 601 });
      targetManager.setFromServer({ cursorId: 27, cursorType: 1, flag: 2 });
      magic.update(performance.now() + 370);
      const aiming = magic.aimed;
      draw('spell-aim');
      targetManager._deactivate({ serial: 0, x: p.x + 5, y: p.y - 3, z: p.z });
      const effect = {
        type: 0,
        sourceSerial: p.serial,
        graphic,
        tx: p.x + 5,
        ty: p.y - 3,
        tz: p.z + 6,
        speed: 5,
        lifetime: 870,
      };
      bus.emit('fx:graphic', effect);
      const flight = scene._effects.effects.find((e) => e.info === effect);
      if (!flight?.sprite) throw Error('Spell projectile did not load');
      scene._effects.tick(0.387, performance.now());
      magic.next = 0;
      magic.update(performance.now() + 158);
      draw('spell-flight');
      const school = magic.trace(effect),
        trail = !!flight._trace;
      bus.emit('diorama:spell', { id: 101 });
      bus.emit('message:journal', { serial: 0xffffffff, type: 1, text: 'Your spell was disrupted.' });
      magic.update(performance.now() + 134);
      draw('spell-break');
      return {
        images,
        aiming,
        school,
        trail,
        phase: magic.cast?.phase,
        error: gc.app.renderer.gl?.getError() ?? 0,
      };
    } finally {
      if (targetManager.cursorId === 27 && targetManager.active) targetManager._deactivate(null);
      magic.clear();
      g.level = before;
      profile.set('graphics.effectsQuality', quality);
    }
  });
  for (const [name, image] of Object.entries(images))
    await writeFile(path.join(out, name + '.png'), Buffer.from(image, 'base64'));
  console.log('Spell feedback', result);
  assert(result.aiming);
  assert.equal(result.school, 'Spellweaving');
  assert(result.trail);
  assert.equal(result.phase, 'break');
  assert.equal(result.error, 0);
  return result;
}

export async function checkTrails(page, out) {
  const { image, ...result } = await page.evaluate(async () => {
    const { gc, world } = window.__uo;
    const { clientPerformanceGovernor: g } = await import('/src/shared/runtime-governor.js');
    const before = g.level;
    const air = gc.scene._terrainAtmosphere;
    const player = world.player;
    try {
      g.level = 'nominal';
      const now = performance.now();
      air.nextFrame = 0;
      air.tick(now, 2);
      const track = air.tracks;
      track.clear();
      // Replay six local steps on resident surfaces. Keep the actual player
      // and the server's movement sequence untouched.
      for (let i = 6; i >= 0; i--) {
        const actor = {
          serial: player.serial,
          x: player.x - i,
          y: player.y,
          z: player.z,
          body: player.body,
          isMounted: i >= 3,
        };
        track.tick(actor, air.pass, 2, now - i * 170);
      }
      gc.app.renderer.render({ container: gc.app.stage });
      return {
        prints: track.marks.filter((m) => m.print).length,
        boots: track.marks.filter((m) => m.print && !m.mounted).length,
        hooves: track.marks.filter((m) => m.print && m.mounted).length,
        image: gc.app.canvas.toDataURL('image/png').split(',')[1],
      };
    } finally {
      air.tracks.clear();
      g.level = before;
    }
  });
  await writeFile(path.join(out, 'tracks.png'), Buffer.from(image, 'base64'));
  console.log('Footprints', result);
  assert(result.hooves && result.boots);
  return result;
}
