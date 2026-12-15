import { createHash, randomUUID } from 'node:crypto';
import { EffectKind, huedEffect, playSound, removeEntity, unicodeMessage, worldItemSA } from '@uo/protocol';
import { clientUpdateRange } from '../world/visibility.js';
import { sceneryItems } from '../net/handlers/scenery-window.js';

const number = (v, min, max) => {
  if (!Number.isSafeInteger(v) || v < min || v > max)
    throw Error(`Expected an integer from ${min} to ${max}.`);
  return v;
};
const word = (s, max = 64) => {
  if (typeof s !== 'string' || !s.trim() || s.length > max || /[\x00-\x1f<>]/.test(s))
    throw Error('Invalid text or empty name.');
  return s.trim();
};
const option = (s, list) => {
  if (!list.includes(s)) throw Error('Unknown option in the blueprint.');
  return s;
};
const hash = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const close = (a, b, r) => a.map === b.map && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= r;
const lamp = (id) => [0xb20, 0xb22, 0xb24].includes(id);
const db = (w) => (w._atelier ??= { version: 1, revision: 0, projects: [], history: [] });
export function blueprint(raw) {
  const id = word(raw.id, 40);
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw Error('Use a lowercase project ID.');
  const { x, y, z, map } = raw.origin;
  const [width, height] = [
    [7168, 4096],
    [7168, 4096],
    [2304, 1600],
    [2560, 2048],
    [1448, 1448],
    [1280, 4096],
  ][number(map, 0, 5)];
  const origin = { map, x: number(x, 0, width - 1), y: number(y, 0, height - 1), z: number(z, -128, 127) };
  if (!Array.isArray(raw.tiles) || raw.tiles.length > 441) throw Error('Choose up to 441 tiles.');
  const coords = new Set();
  let actors = 0;
  const tiles = raw.tiles
    .map((t) => {
      const dx = number(t.dx, -10, 10),
        dy = number(t.dy, -10, 10),
        key = dx + ',' + dy;
      if (coords.has(key)) throw Error('Duplicate tile in the blueprint.');
      coords.add(key);
      number(x + dx, 0, width - 1);
      number(y + dy, 0, height - 1);
      const kind = option(t.kind, ['item', 'actor']);
      if (kind === 'actor' && ++actors > 8) throw Error('At most eight actors per scene.');
      return {
        dx,
        dy,
        kind,
        art: number(t.art, 1, kind === 'actor' ? 0xffff : 0x3fff),
        hue: number(t.hue ?? 0, 0, 0x3fff),
        name: word(t.name),
      };
    })
    .sort((a, b) => a.dy - b.dy || a.dx - b.dx);
  const r = raw.rule;
  if (!Array.isArray(r.cues) || r.cues.length > 32) throw Error('Choose up to 32 cues.');
  const cues = r.cues
    .map((c) => {
      const type = option(c.type, ['speech', 'effect', 'sound', 'light', 'quest']);
      return {
        at: number(c.at, 0, 300),
        type,
        value: number(c.value ?? 0, 0, type === 'light' ? 1 : 0x3fff),
        text: ['speech', 'quest'].includes(type) ? word(c.text, 140) : '',
      };
    })
    .sort((a, b) => a.at - b.at);
  if (!tiles.length && !cues.length) throw Error('Add a brush stroke or a cue first.');
  const deps = raw.dependencies ?? [];
  if (!Array.isArray(deps) || deps.length > 12) throw Error('Up to 12 dependencies allowed.');
  const dependencies = deps.map((d) => {
    const key = word(d.id, 40);
    if (!/^[a-z][a-z0-9-]*$/.test(key) || key === id) throw Error('Invalid dependency ID.');
    return { id: key, version: number(d.version, 1, 999999) };
  });
  if (r.trigger === 'actor' && !actors) throw Error('Add an actor for a double-click trigger.');
  return {
    id,
    title: word(raw.title),
    version: number(raw.version, 1, 999999),
    origin,
    tiles,
    dependencies,
    rule: {
      trigger: option(r.trigger, ['manual', 'enter', 'actor', 'dawn', 'dusk']),
      condition: option(r.condition, ['always', 'day', 'night', 'rain', 'snow']),
      radius: number(r.radius, 1, 18),
      cues,
    },
  };
}
export function packProject(raw) {
  const data = blueprint(raw);
  return { format: 'nodeuo.atelier/1', sha256: hash(data), data };
}
export function unpackProject(pkg) {
  if (pkg?.format !== 'nodeuo.atelier/1' || typeof pkg.sha256 !== 'string' || pkg.sha256 !== hash(pkg.data))
    throw Error('Invalid module format or checksum.');
  return blueprint(pkg.data);
}
export function conditionMet(condition, dn) {
  const phase = dn.currentPhase();
  return (
    condition === 'always' ||
    condition === phase ||
    (condition === 'rain' && [0, 1].includes(dn.weatherKind)) ||
    (condition === 'snow' && dn.weatherKind === 2)
  );
}
export function recordRenderProbe(state, data) {
  if (!state.mobile?._nodeUOConsent?.categories?.diagnostics || !data || !Number.isInteger(data.serial))
    return;
  const sample = { serial: data.serial >>> 0, at: Date.now() };
  for (const key of ['state', 'light'])
    sample[key] = String(data[key] ?? '')
      .replace(/[^a-z-]/g, '')
      .slice(0, 20);
  for (const key of ['chunks', 'objects', 'lights', 'level', 'zoom'])
    sample[key] = Number.isFinite(data[key]) ? Math.min(1e6, Math.max(0, data[key])) : 0;
  state.renderProbes = [...(state.renderProbes ?? []).slice(-15), sample];
}
function inspect(ctx, input) {
  const player = ctx.world.mobiles.get(number(input.player, 1, 0x3fffffff)),
    state = player?.client;
  if (!state) throw Error('Select a connected character.');
  const id = number(input.serial, 1, 0x7fffffff),
    item = ctx.world.items.get(id);
  const target = item ?? ctx.world.mobiles.get(id);
  const sent = !!(item ? state._visibleItems : state._visibleMobiles)?.has(id);
  const samples = player._nodeUOConsent?.categories?.diagnostics
    ? (state.renderProbes?.filter((s) => s.serial === id) ?? [])
    : [];
  const base = clientUpdateRange(state);
  return {
    serial: id,
    kind: item ? 'item' : 'mobile',
    present: !!target,
    sent,
    base,
    x: target?.x,
    y: target?.y,
    z: target?.z,
    map: target?.map,
    sameMap: target?.map === player.map,
    distance: target ? Math.max(Math.abs(player.x - target.x), Math.abs(player.y - target.y)) : null,
    inWindow:
      !!target &&
      (item ? [...sceneryItems(state, base)].some((t) => t.serial === id) : close(target, player, base)),
    contained: !!target?.parent,
    art: item?.itemId ?? target?.body,
    window: state.sceneryWindow,
    enhanced: !!state.nodeUOProtocol?.json,
    samples,
  };
}
function preview(ctx, data, old) {
  const { world } = ctx,
    blocks = [],
    occupied = new Set();
  const o = data.origin;
  for (const k of ['item', 'mobile']) {
    for (const id of world.sectors[k + 'SerialsNear'](o.map, o.x, o.y, 11)) {
      const entity = (k === 'item' ? world.items : world.mobiles).get(id);
      if (
        !entity ||
        entity.parent ||
        !close(entity, o, 10) ||
        Math.abs(entity.z - o.z) > 14 ||
        (old && entity.atelierKey === old.key && old.refs.includes(id))
      )
        continue;
      occupied.add(entity.x + ',' + entity.y);
    }
  }
  for (const t of data.tiles) {
    const x = o.x + t.dx,
      y = o.y + t.dy;
    const restricted = ctx.houses?.houseAt?.(x, y, o.map);
    if (occupied.has(x + ',' + y) || restricted)
      blocks.push({ x, y, reason: restricted ? 'House' : 'Occupied' });
  }
  const a = new Map((old?.data.tiles ?? []).map((t) => [t.dx + ',' + t.dy, t]));
  let added = 0,
    changed = 0;
  for (const t of data.tiles) {
    const k = t.dx + ',' + t.dy;
    if (!a.has(k)) added++;
    else if (JSON.stringify(a.get(k)) !== JSON.stringify(t)) changed++;
    a.delete(k);
  }
  return {
    blocks,
    added,
    changed,
    removed: a.size,
    relocated: !!old && (!close(old.data.origin, o, 0) || old.data.origin.z !== o.z),
    revision: db(world).revision,
    hash: hash(data),
    previous: old?.data.version ?? null,
  };
}
function place(ctx, data) {
  const { world } = ctx,
    refs = [],
    key = randomUUID();
  const project = { data, key, refs };
  try {
    for (const t of data.tiles) {
      const o = data.origin;
      const pos = { x: o.x + t.dx, y: o.y + t.dy, z: o.z, map: o.map, name: t.name, hue: t.hue };
      const e =
        t.kind === 'actor'
          ? world.createMobile({ ...pos, body: t.art, kind: 'atelier-actor', notoriety: 7 })
          : world.createItem({
              ...pos,
              itemId: t.art,
              movable: false,
              kind: 'static',
              light: lamp(t.art) ? 1 : 0,
            });
      if (t.kind === 'actor') e.invulnerable = true;
      e.atelierKey = key;
      refs.push(e.serial);
      if (t.kind === 'item' && t.art === 0xd94) {
        const canopy = world.createItem({ ...pos, itemId: 0xd95, movable: false, kind: 'static' });
        canopy.atelierKey = key;
        refs.push(canopy.serial);
      }
    }
    return project;
  } catch (error) {
    remove(ctx, project);
    throw error;
  }
}
function remove(ctx, project) {
  for (const id of project.refs) {
    const item = ctx.world.items.get(id);
    const e = item ?? ctx.world.mobiles.get(id);
    if (!e || e.atelierKey !== project.key || e.isPlayer || e.client || e.parent || e.controlMaster) continue;
    if (item) ctx.world.destroyItem(id);
    else {
      ctx.ai?.detach?.(id);
      ctx.world.destroyMobile(id);
    }
    for (const s of ctx.connections ?? []) {
      const seen = item ? s._visibleItems : s._visibleMobiles;
      if (seen?.delete(id)) s.send(removeEntity(id));
    }
  }
}
function refresh(ctx, o) {
  for (const s of ctx.connections ?? [])
    if (s.mobile && close(s.mobile, o, 74)) ctx.handlers.refreshSurroundings(s);
}
export function createAtelier(ctx) {
  const { world } = ctx;
  const runs = new Map(),
    cooldown = new Map(),
    visits = new Map(),
    quests = new Map();
  const current = (id) => db(world).projects.find((p) => p.data.id === id);
  function stage(project, at = Date.now(), initiator = null) {
    if (!project || !project.data.rule.cues.length) throw Error('This project has no timeline.');
    if (runs.has(project.key) || runs.size >= 8 || (cooldown.get(project.key) ?? 0) > at)
      throw Error('Timeline is busy or cooling down.');
    if (!conditionMet(project.data.rule.condition, ctx.dayNight))
      throw Error('The scene condition is not met.');
    runs.set(project.key, { project, started: at, step: 0, initiator });
    cooldown.set(project.key, at + 10000);
    return { started: true };
  }
  function cue(p, c, initiator, now) {
    const o = p.data.origin;
    const audience = [...(ctx.connections ?? [])].filter(
      (s) => s.mobile && close(s.mobile, o, p.data.rule.radius),
    );
    const actor = p.refs.map((id) => world.mobiles.get(id)).find((m) => m?.atelierKey === p.key);
    if (c.type === 'light') {
      for (const id of p.refs) {
        const it = world.items.get(id);
        if (!it || it.atelierKey !== p.key || it.parent || it.name == null) continue;
        const lit = lamp(it.itemId) ? it.itemId : it.itemId - 1;
        if (!lamp(lit)) continue;
        it.itemId = it.artId = c.value ? lit : lit + 1;
        it.light = c.value;
        world.markEntityProperties(it, 'item');
        for (const s of ctx.connections ?? []) if (s._visibleItems?.has(id)) s.send(worldItemSA(it));
      }
      return;
    }
    if (c.type === 'quest') {
      for (const s of audience) {
        if (initiator && s.mobile.serial !== initiator) continue;
        const tile = p.data.tiles.find((t) => t.art === c.value);
        const goal = { ...o, x: o.x + (tile?.dx ?? 0), y: o.y + (tile?.dy ?? 0) };
        quests.set(s.mobile.serial, { goal, key: p.key, until: now + 300000 });
        s.sendSystemMessage('Quest / ' + c.text + ' · ' + goal.x + ', ' + goal.y + ' (5 min)');
      }
      return;
    }
    const packet =
      c.type === 'effect'
        ? huedEffect({
            kind: EffectKind.FixedXYZ,
            itemId: c.value,
            fromX: o.x,
            fromY: o.y,
            fromZ: o.z,
            speed: 8,
            duration: 14,
          })
        : c.type === 'sound'
          ? playSound({ ...o, soundId: c.value, volume: 0xff })
          : unicodeMessage({
              serial: actor?.serial ?? 0xffffffff,
              graphic: actor?.body ?? 0xffff,
              name: actor?.name ?? p.data.title,
              type: actor ? 0 : 6,
              hue: 0x35,
              font: 3,
              language: 'ENU',
              text: c.text,
            });
    for (const s of audience) s.send(packet);
  }
  function auto(p, at, serial) {
    try {
      stage(p, at, serial);
    } catch {
      /* an unmet condition or a running scene is normal */
    }
  }
  world.events?.on('mobile:doubleclick', ({ player, target }) => {
    if (!target?.atelierKey) return;
    const p = db(world).projects.find((a) => a.key === target.atelierKey);
    if (p?.data.rule.trigger === 'actor') auto(p, Date.now(), player.serial);
  });
  let last = 0,
    phase;
  function tick(now = Date.now()) {
    if (!world._atelier?.projects?.length) return;
    if (now - last >= 1000) {
      last = now;
      for (const [serial, q] of quests) {
        const m = world.mobiles.get(serial);
        if (!m?.client || now > q.until) {
          quests.delete(serial);
          continue;
        }
        if (close(m, q.goal, 1) && Math.abs(m.z - q.goal.z) <= 12) {
          quests.delete(serial);
          m.client.sendSystemMessage('Destination reached. Scene objective complete!');
          m.client.send(playSound({ ...q.goal, soundId: 0x1f2, volume: 0xff }));
        }
      }
      const next = ctx.dayNight.currentPhase(now);
      for (const p of db(world).projects) {
        const r = p.data.rule;
        if (r.trigger === 'enter') {
          const near = new Set();
          for (const s of ctx.connections ?? [])
            if (s.mobile && close(s.mobile, p.data.origin, r.radius)) {
              near.add(s.mobile.serial);
              if (!visits.get(p.key)?.has(s.mobile.serial)) auto(p, now, s.mobile.serial);
            }
          visits.set(p.key, near);
        } else if (phase && phase !== next && r.trigger === next) auto(p, now);
      }
      phase = next;
    }
    for (const [key, run] of runs) {
      const { cues } = run.project.data.rule;
      while (cues[run.step] && now - run.started >= cues[run.step].at * 1000)
        cue(run.project, cues[run.step++], run.initiator, now);
      if (run.step >= cues.length) runs.delete(key);
    }
  }
  function request(input) {
    const state = db(world),
      op = input.op;
    if (op === 'inspect') return inspect(ctx, input);
    if (op === 'survey') {
      const { x, y, z, map } = input.origin;
      const center = {
        x: number(x, 0, 7167),
        y: number(y, 0, 4095),
        map: number(map, 0, 5),
        z: number(z, -128, 127),
      };
      const rows = [];
      for (const kind of ['mobile', 'item']) {
        for (const id of world.sectors[kind + 'SerialsNear'](map, x, y, 10)) {
          const t = (kind === 'item' ? world.items : world.mobiles).get(id);
          if (!t || t.parent || !close(t, center, 10) || Math.abs(t.z - z) > 14) continue;
          rows.push({ serial: id, kind, x: t.x, y: t.y, z: t.z, art: t.itemId ?? t.body });
          if (rows.length >= 1500) return { rows, truncated: true };
        }
      }
      return { rows };
    }
    if (op === 'status')
      return {
        revision: state.revision,
        phase: ctx.dayNight.currentPhase(),
        weather: ctx.dayNight.weatherKind,
        projects: state.projects.map((p) => ({
          id: p.data.id,
          title: p.data.title,
          origin: p.data.origin,
          version: p.data.version,
          count: p.refs.length,
          running: runs.has(p.key),
        })),
        history: state.history.map(({ before, after, ...h }) => ({
          ...h,
          before: before?.tiles.length,
          after: after?.tiles.length,
        })),
        players: [...(ctx.connections ?? [])]
          .filter((s) => s.mobile)
          .map((s) => ({
            name: s.mobile.name,
            serial: s.mobile.serial,
            x: s.mobile.x,
            y: s.mobile.y,
            z: s.mobile.z,
            map: s.mobile.map,
          })),
      };
    const prior = current(input.id);
    if (op === 'export') {
      if (!prior) throw Error('Unknown project.');
      return packProject(prior.data);
    }
    if (op === 'start') return stage(prior);
    if (op === 'stop') {
      if (!prior) throw Error('Unknown project.');
      return { stopped: runs.delete(prior.key) };
    }
    const historical = state.history.find((h) => h.revision === input.history);
    const raw =
      input.history != null ? historical?.before : input.pkg ? unpackProject(input.pkg) : input.data;
    const data = raw ? blueprint(raw) : null;
    const id = data?.id ?? historical?.id ?? input.id;
    const existing = current(id);
    if (input.history != null && (!historical || historical.id !== id))
      throw Error('Revision no longer available.');
    if (!data && (!existing || (!historical && !input.remove))) throw Error('No matching project.');
    if (op === 'package' && data) return packProject(data);
    if (op === 'simulate' && data)
      return { passes: conditionMet(data.rule.condition, ctx.dayNight), steps: data.rule.cues };
    const diff = data
      ? preview(ctx, data, existing)
      : {
          revision: state.revision,
          hash: hash({ id, remove: true }),
          removed: existing.data.tiles.length,
          blocks: [],
        };
    diff.id = id;
    diff.before = existing?.data;
    const next = state.projects.filter((p) => p !== existing).map((p) => p.data);
    if (data) next.push(data);
    diff.missing = next.flatMap((d) =>
      d.dependencies
        .filter((dep) => !next.some((a) => a.id === dep.id && a.version >= dep.version))
        .map((dep) => d.id + ' needs ' + dep.id + '@' + dep.version),
    );
    if (op === 'preview') return { ...diff, data };
    if (op !== 'apply' || input.hash !== diff.hash || input.revision !== state.revision)
      throw Error('Preview the latest revision first.');
    if (diff.blocks.length) throw Error('The target area is occupied.');
    if (diff.missing.length) throw Error(diff.missing.join(', '));
    if (!existing && state.projects.length >= 48) throw Error('The scene limit is 48.');
    const project = data ? place(ctx, data) : null;
    if (existing) {
      for (const [serial, q] of quests) if (q.key === existing.key) quests.delete(serial);
      runs.delete(existing.key);
      cooldown.delete(existing.key);
      visits.delete(existing.key);
      remove(ctx, existing);
      state.projects.splice(state.projects.indexOf(existing), 1);
    }
    if (project) state.projects.push(project);
    state.history.unshift({
      id,
      revision: ++state.revision,
      at: Date.now(),
      origin: (data ?? existing.data).origin,
      before: existing?.data ?? null,
      after: data,
    });
    state.history.length = Math.min(48, state.history.length);
    if (existing) refresh(ctx, existing.data.origin);
    if (data) refresh(ctx, data.origin);
    return { revision: state.revision, count: project?.refs.length ?? 0, id };
  }
  return { tick, request };
}
