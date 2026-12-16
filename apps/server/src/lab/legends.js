// Private GM Land stage. Only the viewer gets these classic UO packets.
// Serial numbers are reserved, but no mobile is created in the world.
import { EffectKind, healthUpdate, huedEffect, mobileIncoming, playSound, removeEntity } from '@uo/protocol';

export const legendsSeat = Object.freeze({ map: 1, x: 1388, y: 1626, z: 30 });
const shows = new WeakMap();

export function stopLegends(state) {
  const show = shows.get(state);
  if (!show) return;
  shows.delete(state);
  clearTimeout(show.timer);
  if (!state._closed && state.mobile === show.viewer)
    for (const id of show.actors) state.send(removeEntity(id));
}

export function playLegends(world, state) {
  stopLegends(state);
  const viewer = state.mobile;
  const show = { viewer, actors: new Set() };
  shows.set(state, show);
  const alive = () =>
    !state._closed &&
    viewer &&
    viewer === state.mobile &&
    viewer.client === state &&
    viewer.map === legendsSeat.map &&
    Math.abs(viewer.z - legendsSeat.z) < 8 &&
    Math.max(Math.abs(viewer.x - legendsSeat.x), Math.abs(viewer.y - legendsSeat.y)) <= 4;
  const place = (body, x, y, direction) => {
    const serial = world.serial.allocMobile();
    show.actors.add(serial);
    state.send(mobileIncoming({ serial, body, x, y, z: 30, direction, notoriety: 7 }));
    return { serial, x, y };
  };
  const retire = () => {
    for (const id of show.actors) state.send(removeEntity(id));
    show.actors.clear();
  };
  let dragon;
  const breath = (graphic, soundId, hue = 0) => {
    const from = { x: dragon.x, y: dragon.y, z: 30 };
    state.send(
      huedEffect({
        kind: EffectKind.Moving,
        from: dragon.serial,
        fromX: from.x,
        fromY: from.y,
        fromZ: from.z,
        to: viewer.serial,
        toX: viewer.x,
        toY: viewer.y,
        toZ: viewer.z,
        itemId: graphic,
        hue,
        speed: 8,
        duration: 12,
      }),
    );
    state.send(playSound({ soundId, ...from, volume: 0xff }));
  };
  // The two health cues belong to the projection and do not touch anyone's
  // stats. End promptly on walking away, teleport, relog or a second show.
  const cues = [
    [
      0,
      () =>
        state.sendSystemMessage(
          'Living Trammel / Face west. Press F8 in 2D. Private rehearsal · no damage or loot.',
        ),
    ],
    [
      2,
      () => {
        place(50, 1384, 1625, 2);
        place(1423, 1385, 1627, 1);
      },
    ],
    [
      8,
      () => {
        retire();
        place(1400, 1381, 1626, 3);
      },
    ],
    [
      14,
      () => {
        retire();
        dragon = place(197, 1381, 1625, 3);
      },
    ],
    [17, () => breath(0x36d4, 0x15e)],
    [
      20,
      () => {
        state.send(healthUpdate({ serial: dragon.serial, current: 48, max: 100 }));
        breath(0x37cc, 0x64f);
      },
    ],
    [
      23,
      () => {
        state.send(healthUpdate({ serial: dragon.serial, current: 19, max: 100 }));
        breath(0x36d4, 0x15e);
      },
    ],
    [
      26,
      () =>
        state.sendSystemMessage('Rehearsal complete. Try [gmland legends again or [gmland gate to return.'),
    ],
  ];
  const start = Date.now();
  let next = 0;
  function step() {
    if (shows.get(state) !== show) return;
    if (!alive()) return stopLegends(state);
    const elapsed = (Date.now() - start) / 1000;
    while (next < cues.length && cues[next][0] <= elapsed) cues[next++][1]();
    if (next === cues.length) return stopLegends(state);
    show.timer = setTimeout(step, 250);
    show.timer.unref?.();
  }
  step();
}
