import { playSound, removeEntity } from '@uo/protocol';
import { nearbyMobiles, nearbyClients, MAX_UPDATE_RANGE } from '../world/visibility.js';
import { findStandingZ, resolveStep } from '../world/movement.js';
import { traveller, freeNpc } from './frontier-common.js';
import { setSummonDuration, unregisterSummon } from './pets/summon-expire.js';

const fronts = ['storm', 'rain', 'fog', 'snow'];
const cues = [
  ...fronts,
  'bloom',
  'rut',
  'tracks',
  'rubble',
  'ash',
  'scorch',
  'frost',
  'bell',
  'herald',
  'guards',
  'raid',
  'gate',
  'open',
  'clear',
];
const managers = new WeakMap();
function number(n, lo, hi) {
  if (!Number.isInteger(n) || n < lo || n > hi) throw Error(`Expected an integer between ${lo} and ${hi}.`);
  return n;
}
export function eventPlan(data) {
  const { title, origin, steps } = data ?? {};
  if (!Array.isArray(steps) || !steps.length || steps.length > 40) throw Error('Use 1 to 40 cues.');
  if (typeof title !== 'string' || !title.trim() || title.length > 64)
    throw Error('Name this event (up to 64 characters).');
  const x = number(origin?.x, 0, 7167),
    y = number(origin?.y, 0, 4095),
    map = number(origin?.map, 0, 1),
    z = number(origin?.z, -128, 127);
  let length = 0,
    actors = 0,
    gates = 0;
  const timeline = steps
    .map((s) => {
      if (!cues.includes(s?.kind)) throw Error('Unknown cue.');
      const { kind } = s;
      const at = number(s.at, 0, 900);
      const dx = number(s.dx ?? 0, -32, 32),
        dy = number(s.dy ?? 0, -32, 32);
      number(x + dx, 0, 7167);
      number(y + dy, 0, 4095);
      const duration = ['bell', 'herald', 'open', 'clear'].includes(kind)
        ? 1
        : number(s.duration ?? 45, 1, 600);
      const text = kind === 'herald' ? s.text : '';
      if (
        typeof text !== 'string' ||
        text.length > 140 ||
        (kind === 'herald' && !text.trim()) ||
        /\p{Cc}/u.test(text)
      )
        throw Error('Enter a single line of up to 140 characters for the herald.');
      if (['guards', 'raid'].includes(kind) && ++actors > 6)
        throw Error('Limit the score to six pairs of actors.');
      if (kind === 'gate' && ++gates > 4) throw Error('Use up to four barricades.');
      const drift = fronts.includes(kind) ? number(s.drift ?? 0, -4, 4) : 0;
      length = Math.max(length, at + duration);
      return { kind, at, duration, dx, dy, text, drift };
    })
    .sort((a, b) => a.at - b.at);
  return { title: title.trim(), origin: { x, y, map, z }, steps: timeline, length };
}

function vacant(ctx, p) {
  const { world } = ctx,
    { map, x, y, z } = p;
  if (
    x < 0 ||
    y < 0 ||
    x > 7167 ||
    y > 4095 ||
    ctx.houses?.houseAt?.(x, y, map) ||
    world.multiSpatial?.blockersAt?.(map, x, y)?.length
  )
    return;
  if (!nearbyMobiles(world, p, null, 0).next().done) return;
  const top = findStandingZ(map, x, y, z);
  if (top == null || Math.abs(top - z) > 5 || resolveStep(map, x, y, top, x, y) == null) return;
  for (const id of world.sectors.itemSerialsAt(map, x, y)) {
    const item = world.items.get(id);
    if (item?.solid || item?.door) return;
  }
  return { ...p, z: top };
}
function stage(ctx) {
  const { world } = ctx;
  let run = null,
    last = null,
    timer;
  function refresh(p) {
    for (const m of nearbyClients(world, p, null, MAX_UPDATE_RANGE))
      ctx.handlers?.refreshSurroundings?.(m.client);
  }
  function release(r) {
    if (r.effect) return ctx.regionalScenes.remove(r.effect);
    const { entity: e } = r;
    if (r.kind === 'gate') {
      if (world.items.get(e.serial) !== e || !e.eventBarrier || e.parent != null) return;
      world.destroyItem(e.serial);
    } else {
      if (world.mobiles.get(e.serial) !== e || !freeNpc(e)) return;
      ctx.ai?.detach?.(e);
      unregisterSummon(world, e);
      world.destroyMobile(e.serial);
    }
    for (const m of nearbyClients(world, e, null, MAX_UPDATE_RANGE)) m.client.send(removeEntity(e.serial));
  }
  function clear(test) {
    for (const entry of run.owned)
      if (test(entry)) {
        run.owned.delete(entry);
        release(entry);
      }
  }
  function play(s, expires) {
    const { x, y, z, map } = run.plan.origin,
      p = { x: x + s.dx, y: y + s.dy, z, map };
    const { kind } = s;
    if (kind === 'open') return clear((r) => r.kind === 'gate');
    if (kind === 'clear') return clear((r) => r.effect);
    if (kind === 'bell' || kind === 'herald') {
      for (const m of nearbyClients(world, p, null, 18)) {
        if ((m.nodeUOWorldLayer || 'base') !== 'base') continue;
        if (kind === 'bell') m.client.send(playSound({ soundId: 0x1f2, volume: 0xff, ...p }));
        else m.client.sendSystemMessage(s.text);
      }
      return;
    }
    if (['raid', 'guards', 'gate'].includes(kind)) {
      const spots = [];
      for (const off of kind === 'gate' ? [0] : [-1, 1, -2, 2, -3, 3]) {
        const position = vacant(ctx, { ...p, x: p.x + off });
        if (position) spots.push(position);
        if (spots.length === 2) break;
      }
      if (spots.length !== (kind === 'gate' ? 1 : 2)) throw Error('No safe public tile available.');
      for (const position of spots) {
        let e;
        if (kind === 'gate') {
          e = world.createItem({ ...position, itemId: 0x0821, name: 'Temporary barricade', movable: false });
          Object.assign(e, { solid: true, eventBarrier: true, decayAt: expires });
        } else {
          e =
            kind === 'guards'
              ? traveller(world, position, 'Gate watch', 'watch', 400, [
                  [4, 0x1539, 0x47e],
                  [5, 0x1517, 0x530],
                  [11, 0x203b, 0x458],
                  [6, 0x140a, 0],
                ])
              : ctx.spawnFactory(world, 'orc', position);
          if (!e) throw Error('The orc template is unavailable.');
          setSummonDuration(e, Math.max(1, expires - Date.now()), world);
          e.tamable = false;
        }
        run.owned.add({ kind, entity: e, expires });
      }
      refresh(p);
      return;
    }
    const effect = ctx.regionalScenes.trigger(
      { ...p, kind, dx: s.drift, radius: fronts.includes(kind) ? 42 : 3, durationMs: s.duration * 1000 },
      expires - s.duration * 1000,
    );
    run.owned.add({ kind, effect: effect.id, expires });
  }
  function status() {
    if (!run) return { active: false, last };
    const { plan, started, index } = run;
    return {
      active: true,
      title: plan.title,
      started,
      index,
      total: plan.steps.length,
      seconds: Math.floor((Date.now() - started) / 1000),
      length: plan.length,
    };
  }
  function stop(reason) {
    clearTimeout(timer);
    if (run) {
      last = { ...status(), reason };
      clear(() => true);
      run = null;
    }
    return status();
  }
  function tick() {
    try {
      const now = Date.now(),
        { plan, started } = run;
      clear((r) => r.expires <= now);
      while (run.index < plan.steps.length && started + plan.steps[run.index].at * 1000 <= now) {
        const cue = plan.steps[run.index++],
          expires = started + (cue.at + cue.duration) * 1000;
        if (expires > now) play(cue, expires);
      }
      if (now >= started + plan.length * 1000) return stop('complete');
      let due = started + (plan.steps[run.index]?.at ?? plan.length) * 1000;
      for (const r of run.owned) due = Math.min(due, r.expires);
      timer = setTimeout(tick, Math.max(1, due - Date.now()));
      timer.unref?.();
    } catch (error) {
      stop(error.message);
    }
  }
  return (input) => {
    if (input.op === 'status') return status();
    if (input.op === 'stop') return stop('stopped');
    if (!['preview', 'start'].includes(input.op)) throw Error('Unknown event action.');
    const plan = eventPlan(input.plan);
    if (input.op === 'preview') return { plan };
    if (run) throw Error('Stop the current event first.');
    run = { plan, index: 0, started: Date.now(), owned: new Set() };
    tick();
    if (!run) throw Error(last.reason);
    return status();
  };
}
export function directEvent(ctx, input) {
  if (!managers.has(ctx)) managers.set(ctx, stage(ctx));
  return managers.get(ctx)(input);
}
