import { profile } from '../managers/profile-manager.js';
import { CUTOFF_HZ } from '../managers/world-acoustics.js';
import { isBossTarget } from '../managers/acoustic-places.js';
import { FLAG_WALL } from '../shared/tiledata-flags.js';
import { buildAccent } from './diorama-resonance.js';
import { mountKind } from './diorama-steeds.js';

const clamp = (v) => Math.max(0, Math.min(1, v));
const vaults = new Set(['cave', 'dungeon', 'crypt', 'underwater']);
const towns = new Set(['town', 'tavern', 'market', 'guild', 'hall', 'cathedral', 'library']);
const horse = (m) => {
  const breed = mountKind(m.mounted ? m.gear?.[25]?.body : m.body);
  return (
    breed === 'horse' ||
    breed === 'nightmare' ||
    breed === 'unicorn' ||
    m.species === 'horse' ||
    (m.mounted && !breed)
  );
};
const position = (m, model) => ({
  x: model.ox + Math.round(m.x),
  y: model.oz + Math.round(m.z),
  z: model.height + Math.round(m.y * 7),
});

// Four short local probes estimate the first reflected sound. Reuse the
// scene's visible walls and emitters. Never query mobiles outside the
// existing visible figure list or hunt for hidden passages.
export function soundField(model, p, place) {
  const reach = [9, 9, 9, 9],
    nearest = {};
  const doors = [];
  let urban = 0;
  function inspect(o) {
    if (o.hidden) return;
    const dx = o.x - p.x,
      dz = o.z - p.z,
      dy = o.y - p.y;
    if (Math.max(Math.abs(dx), Math.abs(dz)) > 9 || Math.abs(dy) > 4) return;
    const name = o.name ?? '';
    if (o.role === 'door' && Math.abs(dy) < 1.42 && dx * dx + dz * dz < 49) doors.push(o);
    if (o.doorOpen) return;
    const tall = dy + (o.height ?? 0) / 7;
    if (
      (o.flags & FLAG_WALL || o.role === 'wall' || /wall|pillar|column|arch/.test(name)) &&
      dy < 1.6 &&
      tall > 1.2
    ) {
      if (Math.abs(dx) < 0.77) reach[dz < 0 ? 0 : 1] = Math.min(reach[dz < 0 ? 0 : 1], Math.abs(dz));
      if (Math.abs(dz) < 0.77) reach[dx < 0 ? 2 : 3] = Math.min(reach[dx < 0 ? 2 : 3], Math.abs(dx));
    }
    const kind = /^(?:pier|rope|mast|sail|ship deck|rigging)$/.test(name)
      ? 'rigging'
      : /wood.*floor|floor.*wood|board floor|plank floor|wooden boards|wooden planks/.test(name) &&
          Math.abs(dy) < 0.7
        ? 'floor'
        : /window|shutter/.test(name)
          ? 'window'
          : /waterfall|fountain|well$/.test(name)
            ? 'water'
            : /anvil|forge/.test(name)
              ? 'smith'
              : /town crier|shop sign|lamp post|bell|bank|inn sign/.test(name)
                ? 'town'
                : /tree|pine|cypress|willow|cedar/.test(name)
                  ? 'tree'
                  : /stalagmite|flowstone|stalactite/.test(name)
                    ? 'drip'
                    : /lava|campfire|embers|fire pit/.test(name) ||
                        (name === 'fireplace' && o.flags & 0x800000)
                      ? 'heat'
                      : undefined;
    if (!kind) return;
    if (kind === 'smith' || kind === 'town') urban++;
    const dist = dx * dx + dz * dz + dy * dy;
    if (!nearest[kind] || nearest[kind].dist > dist) nearest[kind] = { dist, point: o };
  }
  for (const o of model.objects ?? []) inspect(o);
  for (const house of model.houses ?? []) {
    if (house.boat) inspect({ x: house.x, y: house.y, z: house.z, name: 'rigging', hidden: house.hidden });
    else for (const o of house.tiles ?? []) inspect(o);
  }
  const cavern = !!model.underground || vaults.has(place);
  const span = reach.reduce((a, b) => a + b, 0) / 4;
  return {
    nearest,
    doors,
    enclosed: reach.filter((d) => d < 9).length >= 3,
    cavern,
    town: !cavern && (towns.has(place) || urban >= 2),
    delay: 0.034 + span * 0.009,
    cutoff: 3010 - span * 159,
  };
}

// Use the nearest visible threshold's live graphic when available. The
// terrain snapshot itself may be unchanged for many open/close cycles.
export function rainLeak(doors, hero, world, model) {
  let leak = 0.29;
  for (const d of doors) {
    const item = d.serial ? world.items?.get(d.serial) : null;
    if (item && (item.hidden || item.parent || (item.map ?? model.map) !== model.map)) continue;
    const open = item
      ? d.doorLift
        ? (item.z - model.height) / 7 - d.y > 1.3
        : item.itemId === d.id + Number(!d.doorOpen)
      : d.doorOpen;
    if (!open) continue;
    leak = Math.max(leak, 1 - 0.118 * Math.hypot(d.x - hero.x, d.z - hero.z));
  }
  return leak;
}

export function createSoundscape(manager, settings = profile) {
  const active = new Set(),
    cache = new Map(),
    casting = new Set(),
    nearby = new Set();
  let context, bed, echo, field, lastModel, lastPlace, player, map, scene;
  let previous = 0,
    next = 0,
    ambience = 0,
    tack = 0,
    beast = 0,
    spell = 0,
    turn = 0;
  let disabled = false,
    boardDue = 0,
    rustle = 0,
    pulse = 0,
    stepDue = 0,
    turnBeat = 0;
  const volume = (name, fallback) => clamp(settings.get('audio.' + name) ?? fallback);
  function clean(voice) {
    if (!active.delete(voice)) return;
    for (const node of voice.nodes) node.disconnect();
  }
  function stop() {
    for (const voice of active) {
      try {
        voice.source.stop();
      } catch {
        /* already stopped */
      }
      clean(voice);
    }
    if (echo) {
      // Only remove this send. The dry path and the manager's convolver
      // belong to the game, including after the 3D camera closes.
      try {
        echo.input.disconnect(echo.feed);
      } catch {
        /* context has closed */
      }
      echo.feed.disconnect();
      echo.delay.disconnect();
      echo.low.disconnect();
      echo = undefined;
    }
    bed?.disconnect();
    bed = field = context = lastModel = player = undefined;
    next = ambience = tack = beast = spell = 0;
    casting.clear();
    rustle = pulse = stepDue = turnBeat = 0;
    boardDue = 0;
    cache.clear();
  }

  function room(enabled) {
    if (!enabled && !echo) return;
    if (enabled && !echo && context.createDelay && context.createBiquadFilter) {
      const feed = context.createGain(),
        delay = context.createDelay(0.2),
        low = context.createBiquadFilter();
      low.type = 'lowpass';
      low.Q.value = 0.47;
      feed.gain.value = 0;
      const input = manager._sfx;
      echo = { input, feed, delay, low };
      input.connect(feed);
      feed.connect(delay);
      delay.connect(low);
      low.connect(manager._master);
    }
    if (!echo) return;
    const at = context.currentTime;
    // A single short early reflection complements the manager's later
    // convolved tail. No feedback loop and no rerouting of UI or music.
    const gain = enabled ? (manager._wet?.gain.value > 0.06 ? 0.106 : 0.174) * (field.cavern ? 1 : 0.53) : 0;
    if (gain !== echo.level) {
      echo.feed.gain.setTargetAtTime(gain, at, 0.093);
      echo.level = gain;
    }
    if (enabled && echo.duration !== field.delay) {
      echo.delay.delayTime.setTargetAtTime(field.delay, at, 0.19);
      echo.low.frequency.setTargetAtTime(field.cutoff, at, 0.16);
      echo.duration = field.delay;
    }
  }

  function play(name, target, source, level, pace = 1) {
    if (active.size >= 6 || level <= 0) return;
    const spatial = source && settings.get('audio.enableSfx3d') !== false;
    const mix = spatial ? manager.spatialMix(source) : { gain: 1, pan: 0, barrier: 0 };
    if (!(mix.gain > 0.002)) return;
    const src = context.createBufferSource(),
      gain = context.createGain();
    if (!cache.has(name)) cache.set(name, buildAccent(context, name));
    src.buffer = cache.get(name);
    src.playbackRate.value = pace;
    const voice = { source: src, nodes: [src, gain] };
    active.add(voice);
    src.addEventListener('ended', () => clean(voice), { once: true });
    gain.gain.value = level * mix.gain;
    let tail = src;
    let cutoff;
    if (spatial && context.createBiquadFilter) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      cutoff = filter.frequency;
      cutoff.value = CUTOFF_HZ[mix.barrier] || 19000;
      filter.Q.value = 0.59;
      voice.nodes.push(filter);
      tail.connect(filter);
      tail = filter;
    }
    if (spatial && context.createStereoPanner) {
      const pan = context.createStereoPanner();
      voice.nodes.push(pan);
      pan.pan.value = mix.pan;
      manager.cameraListener?.track({
        node: src,
        listener: player,
        source,
        mix,
        cutoff,
        pan: pan.pan,
        gain: gain.gain,
        volume: level,
      });
      tail.connect(pan);
      tail = pan;
    }
    tail.connect(gain);
    gain.connect(target);
    src.start();
  }

  function tick(world, model, travellers, climate, now, hero) {
    const ctx = manager.ctx;
    if (
      context &&
      (ctx !== context ||
        map !== model?.map ||
        player !== world?.player ||
        scene !== manager._scene ||
        now < previous)
    )
      stop();
    previous = now;
    if (
      !world?.player ||
      !hero ||
      !model ||
      model.map !== world.mapId ||
      world.paused ||
      hero.ghost ||
      world.playerGhost ||
      ctx?.state !== 'running' ||
      !manager._master ||
      !manager._sfx ||
      !volume('master', 0.6) ||
      settings.get('audio.environment') === false ||
      (globalThis.document?.hidden &&
        settings.get('audio.muteOnBlur') !== false &&
        settings.get('audio.reproduceSoundsInBackground') !== true)
    ) {
      if (context) stop();
      return;
    }
    if (now < next) return;
    next = now + 83;
    const ambient = volume('ambient', 0.3),
      effects = volume('sfx', 0.7);
    if (!ambient && !effects) {
      if (context) stop();
      return;
    }
    if (!context) {
      context = ctx;
      player = world.player;
      map = model.map;
      scene = manager._scene;
      bed = ctx.createGain();
      bed.connect(manager._master);
      ambience = now + 630;
    }
    if (bed.gain.value !== ambient) bed.gain.value = ambient;
    const place = manager._place ?? world.lastRegionKind;
    if (
      model !== lastModel ||
      place !== lastPlace ||
      Math.abs(hero.x - field.x) > 2 ||
      Math.abs(hero.z - field.z) > 2
    ) {
      field = soundField(model, hero, place);
      field.x = hero.x;
      field.z = hero.z;
      lastModel = model;
      lastPlace = place;
    }
    room((field.cavern || field.enclosed || world.playerIndoors) && effects > 0);
    const bard = manager._bardUntil > now;
    const combat = manager._inCombat || hero.warMode;
    const quiet = bard ? 0.19 : combat ? 0.58 : 1;
    // The existing step mixer owns player footfalls. Add only movement
    // of equipped layers and one nearby non-player at a time.
    const steps = effects && settings.get('audio.footstepSfx') !== false ? volume('footsteps', 0.7) : 0;
    if (
      steps &&
      now >= boardDue &&
      world.playerIndoors &&
      !hero.mounted &&
      hero.stride &&
      field.nearest.floor &&
      Math.hypot(field.nearest.floor.point.x - hero.x, field.nearest.floor.point.z - hero.z) < 1.25
    ) {
      play('boards', manager._sfx, null, 0.21 * steps * quiet, 0.86 + Math.random() * 0.23);
      boardDue = now + 1800 + Math.random() * 1600;
    }
    if (
      steps &&
      now >= rustle &&
      !hero.ghost &&
      !hero.mounted &&
      (hero.stride || hero.running) &&
      hero.gear
    ) {
      const armour = [13, 19, 7, 5, 14].map((k) => hero.gear[k]).filter(Boolean);
      if (armour.length) {
        const metal = armour.some(
          (item) =>
            /plate|chain|ringmail|metal|scale/i.test(item.name) ||
            item.material === 16 ||
            (item.id >= 0x13bb && item.id <= 0x13c4) ||
            (item.id >= 0x1410 && item.id <= 0x141a),
        );
        play(metal ? 'links' : 'hide', manager._sfx, null, 0.16 * steps * quiet, hero.running ? 1.13 : 0.94);
      }
      rustle = now + (hero.running ? 247 : 434);
    }
    let walker,
      best = 42;
    nearby.clear();
    let boss,
      steed,
      closest = 45;
    function inspect(m) {
      if (!m || m.ghost || m.hidden) return;
      const distance = (m.x - hero.x) ** 2 + (m.z - hero.z) ** 2 + (m.y - hero.y) ** 2;
      if (distance > 144) return;
      if (steps && m !== hero && distance < best && !m.mounted && (m.stride || m.running) && m.humanoid) {
        best = distance;
        walker = m;
      }
      if (m.action === 'cast') {
        nearby.add(m.serial);
        if (!casting.has(m.serial) && effects && now >= spell) {
          play(
            'resonance',
            manager._sfx,
            m === hero ? null : position(m, model),
            0.22 * (bard ? 0.25 : 1),
            0.93 + ((m.actionTint ?? m.serial) & 7) * 0.021,
          );
          spell = now + 315;
        }
      }
      if (distance < closest && horse(m)) {
        steed = m;
        closest = distance;
      }
      if (combat && m !== hero && m.serial === manager._target && isBossTarget(world.mobiles?.get(m.serial)))
        boss = m;
    }
    inspect(hero);
    for (const m of travellers ?? []) inspect(m);
    casting.clear();
    for (const id of nearby) casting.add(id);
    if (steed && effects && now >= tack && settings.get('audio.footstepSfx') !== false) {
      const moving = !!(steed.stride || steed.lift || steed.running);
      const volumeAtStep = volume('footsteps', 0.7);
      if (volumeAtStep)
        play(
          moving ? 'tack' : 'breath',
          manager._sfx,
          steed === hero ? null : position(steed, model),
          volumeAtStep * quiet * (moving ? 0.18 : 0.331),
          0.96 + ((steed.serial ?? 0) & 3) * 0.035,
        );
      tack = now + (moving ? (steed.running ? 841 : 1281) : 6900);
    }
    if (boss && effects && now >= beast && !bard && settings.get('audio.combatMusic') !== false) {
      play('roar', manager._sfx, position(boss, model), 0.446, 0.9 + ((boss.serial ?? 0) & 3) * 0.046);
      beast = now + 6900;
    }
    if (walker && now >= stepDue) {
      play(
        'scuff',
        manager._sfx,
        position(walker, model),
        0.216 * steps * quiet,
        0.93 + ((walker.serial ?? 0) % 5) * 0.043,
      );
      stepDue = now + (walker.running ? 206 : 383);
    }
    // A restrained percussion layer follows combat intensity. No new
    // element, looping timer or music routing is needed.
    if (
      !bard &&
      manager._inCombat &&
      hero.warMode &&
      manager._music &&
      now >= pulse &&
      settings.get('audio.combatMusic') !== false &&
      volume('music', 0.4) > 0
    ) {
      const maximum = world.player.hpMax ?? world.player.hitsMax;
      const urgent = boss || (maximum > 0 && (world.player.hp ?? world.player.hits) / maximum < 0.35);
      play('pulse', manager._music, null, turnBeat % 4 === 0 ? 0.34 : 0.22, urgent ? 1.15 : 1);
      pulse = now + (urgent ? 588 : 794);
      turnBeat++;
    }
    if (!ambient || now < ambience || bard) return;
    const objects = field.nearest,
      night = world.lightLevel >= 12;
    let name, point;
    const wet = clamp(climate?.rain ?? 0);
    const variation = turn++ % 4;
    const inside = world.playerIndoors && !field.cavern;
    const patrons =
      inside &&
      travellers?.filter(
        (m) =>
          m.humanoid &&
          !m.hidden &&
          !m.ghost &&
          Math.abs(m.y - hero.y) < 1.5 &&
          Math.hypot(m.x - hero.x, m.z - hero.z) < 5,
      );
    if (inside && wet > 0.15 && (objects.window || field.doors.length) && variation % 2 === 0) {
      name = 'eaves';
      point = objects.window ?? { point: field.doors[0] };
    } else if (!inside && !field.cavern && objects.rigging && variation !== 3) {
      name = variation === 1 ? 'boards' : 'rigging';
      point = objects.rigging;
    } else if (patrons?.length >= 2 && (field.town || place === 'tavern') && variation === 3) {
      name = 'parlour';
      point = { point: patrons[0] };
    } else if (objects.heat && variation === 1) {
      name = 'embers';
      point = objects.heat;
    } else if (objects.water && variation === 2) {
      name = 'brook';
      point = objects.water;
    } else if (field.cavern) {
      name = variation === 3 ? 'flutter' : 'drip';
      point = objects.drip ?? objects.water;
    } else if (field.town) {
      name = objects.smith && !night && variation !== 1 ? 'tink' : 'bell';
      point = name === 'tink' ? objects.smith : objects.town;
    } else {
      name = wet > 0.36 || climate?.storm || variation % 2 ? 'bough' : night ? 'owl' : 'bird';
      point = objects.tree;
    }
    const gain =
      quiet *
      (field.cavern
        ? 1
        : world.playerIndoors
          ? ['parlour', 'embers', 'tink', 'eaves'].includes(name)
            ? 0.79
            : 0.23
          : 1 - 0.49 * wet) *
      (manager._ambientEl ? 0.43 : 1);
    const leak = name === 'eaves' ? rainLeak(field.doors, hero, world, model) : 1;
    const pace = (0.946 + Math.random() * 0.108) * (0.84 + 0.16 * leak);
    play(
      name,
      bed,
      point ? position(point.point, model) : null,
      gain * (name === 'bell' ? 0.277 : 0.554) * leak,
      pace,
    );
    ambience = now + (field.cavern ? 2380 : field.town ? 6510 : 3810) + Math.random() * 3960;
  }
  return {
    update(...args) {
      if (disabled) return;
      try {
        tick(...args);
      } catch {
        // Partial Web Audio support must never interrupt the game or its
        // regular positional sounds.
        disabled = true;
        stop();
      }
    },
    dispose: stop,
  };
}
