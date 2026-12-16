import { startSong, endSong, currentSong, crystalSites } from './aurora.js';
import { watchPier, approachStart, approachPath } from './harbour-watch.js';
import { course, darkWater, launch, retire, tideLedger } from './tide-route.js';
import { districtOutcome, retireDistrict } from './realm-recovery.js';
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
  'decision',
  'outcome',
  'haunt',
  'watch',
  'aurora',
  'ferry',
  'caravan',
];
const managers = new WeakMap();
const suspend = Symbol('suspend');
export function suspendDirection(ctx) {
  managers.get(ctx)?.(suspend);
  managers.delete(ctx);
}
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
  const requires = data.requires ?? 'always';
  if (!['always', 'crowd', 'night', 'weather'].includes(requires)) throw Error('Unknown start requirement.');
  const minimumPlayers = requires === 'crowd' ? number(data.minimumPlayers ?? 1, 1, 100) : 1;
  let routes = 0;
  const timeline = steps
    .map((s) => {
      if (!cues.includes(s?.kind)) throw Error('Unknown cue.');
      const { kind } = s;
      const at = number(s.at, 0, 900);
      const dx = number(s.dx ?? 0, -32, 32),
        dy = number(s.dy ?? 0, -32, 32);
      number(x + dx, 0, 7167);
      number(y + dy, 0, 4095);
      const duration = ['bell', 'herald', 'open', 'clear', 'decision', 'outcome'].includes(kind)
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
      const when = s.when ?? 'always',
        test = kind === 'decision' ? (s.test ?? 'defended') : 'defended';
      if (
        !['always', 'win', 'loss'].includes(when) ||
        !['defended', 'crowd', 'night', 'weather', 'freed'].includes(test)
      )
        throw Error('Unknown condition.');
      const minimum = test === 'crowd' ? number(s.minimum ?? 2, 1, 100) : 1;
      const cue = { kind, at, duration, dx, dy, text, drift, when, test, minimum };
      if (kind === 'aurora') {
        if (++routes > 1) throw Error('Use one passage or crystal circle per score.');
        if (duration < 60 || x + dx < 2 || y + dy < 3 || x + dx > 7165)
          throw Error('Allow 60 seconds and space for three crystals.');
        cue.seed = number(s.seed ?? 317, 1, 65535);
      }
      if (kind === 'watch') {
        if (++routes > 1) throw Error('Use one travelling party per score.');
        if (
          dx ||
          dy ||
          map !== watchPier.map ||
          z !== watchPier.z ||
          x !== watchPier.x ||
          y !== watchPier.y ||
          duration < 45
        )
          throw Error('Use Britain pier (Trammel 1482, 1766, Z -2), zero offsets and at least 45 seconds.');
        actors += 2;
      }
      if (['haunt', 'ferry', 'caravan'].includes(kind)) {
        if (++routes > 1) throw Error('Use one travelling party per score.');
        if (kind !== 'caravan' && z !== -5) throw Error('Set sea level to Z -5.');
        cue.path = course(s.path, x + dx, y + dy);
        actors += 2;
      }
      return cue;
    })
    .sort((a, b) => a.at - b.at);
  let decision = false,
    outcome = false;
  for (const s of timeline) {
    if (s.when !== 'always' && !decision) throw Error('Place a decision before conditional cues.');
    if (s.kind === 'decision') {
      if (s.when !== 'always') throw Error('A decision must run on both paths.');
      if (
        s.test === 'defended' &&
        !timeline.some((r) => r.kind === 'raid' && r.at < s.at && r.at + r.duration > s.at)
      )
        throw Error('Check the defence during a raid.');
      decision = true;
    }
    if (s.kind === 'outcome') {
      if (outcome || !decision) throw Error('Use one district outcome after a decision.');
      outcome = true;
    }
  }
  if (actors > 8) throw Error('Too many actors. Remove some teams.');
  return { title: title.trim(), origin: { x, y, map, z }, steps: timeline, length, requires, minimumPlayers };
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
    if (r.song) {
      run.song = null;
      return endSong(world, r.song);
    }
    if (r.route) return retire(ctx, r.route);
    if (r.effect) return ctx.regionalScenes?.remove(r.effect);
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
    if (kind === 'aurora') {
      const song = startSong(ctx, p, s.seed, expires);
      run.song = song;
      run.owned.add({ kind, song, expires });
      return;
    }
    if (s.path || kind === 'watch') {
      const route =
        kind === 'watch'
          ? launch(ctx, approachStart, kind, approachPath, expires)
          : launch(ctx, p, kind, s.path, expires);
      run.route = route;
      run.owned.add({ kind, route, expires });
      return;
    }
    if (kind === 'decision') {
      const now = Date.now();
      let count = 0,
        total = 0;
      if (s.test === 'freed')
        run.result =
          !!run.route &&
          ((tideLedger(world)?.id === run.route && tideLedger(world).ending === 'freed') ||
            world._livingWorld?.lastReleased === run.route);
      else if (s.test === 'weather') run.result = darkWater(ctx, p, now);
      else if (s.test === 'defended') {
        for (const entry of run.owned)
          if (entry.kind === 'raid') {
            total++;
            if (entry.entity.hp <= 0) count++;
          }
        run.result = total > 0 && count === total;
      } else if (s.test === 'crowd') {
        for (const m of nearbyClients(world, p, null, 18)) {
          if (m.isPlayer && !m.hidden && !m.ghost && m.hp > 0 && !(m.flags & 0x80) && !m.client?._closed)
            count++;
        }
        total = s.minimum;
        run.result = count >= total;
      } else {
        const hour = ctx.dayNight?.hourOfDay?.(now) ?? 12;
        run.result = hour >= 20 || hour < 6;
      }
      run.branch = run.result ? 'win' : 'loss';
      run.decision = { test: s.test, count, total, at: s.at };
      return;
    }
    if (kind === 'outcome') {
      if (!run.branch) throw Error('Missing decision.');
      run.district = districtOutcome(ctx, p, run.result);
      return;
    }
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
    const tide = tideLedger(world);
    if (
      kind === 'fog' &&
      tide?.watch &&
      tide.id === run.route &&
      tide.expires === expires &&
      !tide.watch.fogId
    ) {
      tide.watch.fogId = effect.id;
      world.mutationJournal?.markMetaDirty?.();
    }
    run.owned.add({ kind, effect: effect.id, expires });
  }
  function disturbed(now) {
    if (!run?.song || currentSong(world)?.id === run.song) return false;
    for (const entry of run.owned) if (entry.song === run.song) return now < entry.expires;
    return false;
  }
  // A late final note may extend its own crystal cue. Other cues and
  // explicit operator stops keep their original deadlines.
  function endAt() {
    const song = currentSong(world);
    return Math.max(run.started + run.plan.length * 1000, song && song.id === run.song ? song.expires : 0);
  }
  function status() {
    const tide = tideLedger(world);
    const song = currentSong(world);
    const aurora = song && { phase: song.phase, step: song.step, performers: song.players.length };
    const watch = tide?.watch && {
      lit: tide.watch.lights.filter((l) => l.lit).length,
      phase: tide.arrived ? 'At anchor' : tide.watch.complete ? 'Approaching' : 'Waiting',
    };
    if (!run) {
      if (song)
        return {
          active: true,
          title: 'The Northern Lights (resumed)',
          started: song.started,
          index: 1,
          total: 1,
          seconds: Math.floor((Date.now() - song.started) / 1000),
          length: Math.ceil((song.expires - song.started) / 1000),
          aurora,
        };
      if (!watch) return { active: false, last };
      const { started } = tide.watch;
      return {
        active: true,
        title: 'The Lantern Watch (resumed)',
        started,
        index: 1,
        total: 1,
        seconds: Math.floor((Date.now() - started) / 1000),
        length: Math.ceil((tide.expires - started) / 1000),
        watch,
      };
    }
    const { plan, started, index } = run;
    return {
      active: true,
      aurora,
      watch,
      title: plan.title,
      started,
      index,
      branch: run.branch,
      decision: run.decision,
      skipped: run.skipped,
      total: plan.steps.length,
      seconds: Math.floor((Date.now() - started) / 1000),
      length: Math.ceil((endAt() - started) / 1000),
    };
  }
  function stop(reason) {
    clearTimeout(timer);
    if (!run && currentSong(world)) endSong(world, currentSong(world).id);
    if (!run && tideLedger(world)?.watch) retire(ctx, tideLedger(world).id);
    if (run) {
      last = { ...status(), reason };
      if (reason !== 'complete' && run.district) retireDistrict(ctx, run.district);
      clear(() => true);
      run = null;
    }
    return status();
  }
  function tick() {
    try {
      const now = Date.now(),
        { plan, started } = run;
      const song = currentSong(world);
      if (disturbed(now)) return stop('The crystal circle was disturbed.');
      if (song && song.id === run.song) {
        for (const r of run.owned) if (r.song === song.id) r.expires = song.expires;
      }
      clear((r) => r.expires <= now);
      while (run.index < plan.steps.length && started + plan.steps[run.index].at * 1000 <= now) {
        const cue = plan.steps[run.index++],
          expires = started + (cue.at + cue.duration) * 1000;
        if (cue.when !== 'always' && cue.when !== run.branch) {
          run.skipped++;
          continue;
        }
        if (
          expires > now ||
          cue.kind === 'decision' ||
          cue.kind === 'outcome' ||
          cue.kind === 'open' ||
          cue.kind === 'clear'
        )
          play(cue, expires);
      }
      const end = endAt();
      if (now >= end) return stop('complete');
      let due = run.index < plan.steps.length ? started + plan.steps[run.index].at * 1000 : end;
      for (const r of run.owned) due = Math.min(due, r.expires);
      timer = setTimeout(tick, Math.max(1, due - Date.now()));
      timer.unref?.();
    } catch (error) {
      stop(error.message);
    }
  }
  return (input) => {
    // A disturbed circle can disappear between scheduled cues.
    if (disturbed(Date.now())) stop('The crystal circle was disturbed.');
    if (input === suspend) {
      clearTimeout(timer);
      if (!run) return;
      // Preserve the saved ship and its matching fog, but release all other
      // transient actors. A graceful restart must not act like Stop & clear.
      const tide = tideLedger(world);
      if (run.song && currentSong(world)?.id === run.song) clear((r) => r.song !== run.song);
      else {
        if (!tide?.watch || run.route !== tide.id) return stop('stopped');
        clear((r) => r.route !== tide.id && !(r.effect && r.effect === tide.watch.fogId));
      }
      if (run.district) retireDistrict(ctx, run.district);
      run = null;
      return;
    }
    if (input.op === 'status') return status();
    if (input.op === 'stop') return stop('stopped');
    if (!['preview', 'start'].includes(input.op)) throw Error('Unknown event action.');
    const plan = eventPlan(input.plan);
    if (input.op === 'preview') {
      const song = plan.steps.find((s) => s.kind === 'aurora');
      if (song)
        crystalSites(ctx, { ...plan.origin, x: plan.origin.x + song.dx, y: plan.origin.y + song.dy }, true);
      return { plan };
    }
    if (run || currentSong(world) || tideLedger(world)?.watch) throw Error('Stop the current event first.');
    if (plan.requires === 'weather' && !darkWater(ctx, plan.origin, Date.now()))
      throw Error('Wait for a storm or a fog bank.');
    if (plan.requires === 'night') {
      const h = ctx.dayNight?.hourOfDay?.(Date.now()) ?? 12;
      if (h >= 6 && h < 20) throw Error('Wait until dusk.');
    }
    if (plan.requires === 'crowd') {
      let present = 0;
      for (const m of nearbyClients(world, plan.origin, null, 18))
        if (m.isPlayer && !m.hidden && !m.ghost && m.hp > 0 && !(m.flags & 0x80) && !m.client?._closed)
          present++;
      if (present < plan.minimumPlayers) throw Error('Gather more players at the origin.');
    }
    run = { plan, index: 0, started: Date.now(), owned: new Set(), skipped: 0 };
    tick();
    if (!run) throw Error(last.reason);
    return status();
  };
}
export function directEvent(ctx, input) {
  if (!managers.has(ctx)) managers.set(ctx, stage(ctx));
  return managers.get(ctx)(input);
}
