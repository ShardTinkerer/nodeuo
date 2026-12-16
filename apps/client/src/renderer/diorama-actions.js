import { macroManager } from '../managers/macro-manager.js';
import { CursorType, targetManager } from '../managers/target-manager.js';
import { net } from '../net/net-client.js';
import { buildStatusRequest } from '../net/outgoing.js';
import { MAGERY_SPELLS as MAGERY, spellsForSchool } from '../ui/gumps/spell-data.js';
import { STRIDE, TRIANGLE_SIZE } from './diorama-geometry.js';
import { BATCH, indexMesh } from './diorama-index.js';
import { archeryItem } from './diorama-wardrobe.js';
import { bus } from '../core/event-bus.js';

export { MAGERY };
export const schools = new Map([
  ['Magery', MAGERY],
  ['Necromancy', spellsForSchool(0xffb2)],
  ['Chivalry', spellsForSchool(0xffb3)],
  ['Spellweaving', spellsForSchool(0xffb6)],
  ['Mysticism', spellsForSchool(0xffb7)],
]);

// Two-sided Möller–Trumbore. Keep the centre ray aligned with cameraFrame
// and the near clip plane in diorama-shaders. Coincident edges are hits.
function intersect(mesh, eye, dx, dy, dz, limit = Infinity) {
  if (!mesh) return null;
  const { data: v, boxes: b } = mesh;
  const ix = 1 / (dx || 1e-12),
    iy = 1 / (dy || 1e-12),
    iz = 1 / (dz || 1e-12);
  let face = -1,
    floor = false;
  for (let k = 0, start = 0; k < b.length; k += 6, start += BATCH) {
    const ax = (b[k] - eye.x - 1e-6) * ix,
      bx = (b[k + 3] - eye.x + 1e-6) * ix;
    const ay = (b[k + 1] - eye.y - 1e-6) * iy,
      by = (b[k + 4] - eye.y + 1e-6) * iy;
    const az = (b[k + 2] - eye.z - 1e-6) * iz,
      bz = (b[k + 5] - eye.z + 1e-6) * iz;
    const near = Math.max(0.0525, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
    if (near > Math.min(limit, Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz))) continue;
    for (let i = Math.max(start, mesh.skip ?? 0), end = Math.min(start + BATCH, v.length); i < end; i += TRIANGLE_SIZE) {
      const j = i + STRIDE,
        l = j + STRIDE;
      const ux = v[j] - v[i],
        uy = v[j + 1] - v[i + 1],
        uz = v[j + 2] - v[i + 2];
      const vx = v[l] - v[i],
        vy = v[l + 1] - v[i + 1],
        vz = v[l + 2] - v[i + 2];
      const px = dy * vz - dz * vy,
        py = dz * vx - dx * vz,
        pz = dx * vy - dy * vx;
      const det = ux * px + uy * py + uz * pz;
      if (Math.abs(det) < 1e-9) continue;
      const tx = eye.x - v[i],
        ty = eye.y - v[i + 1],
        tz = eye.z - v[i + 2];
      const u = (tx * px + ty * py + tz * pz) / det;
      if (u < -1e-7 || u > 1.0000001) continue;
      const qx = ty * uz - tz * uy,
        qy = tz * ux - tx * uz,
        qz = tx * uy - ty * ux;
      const w = (dx * qx + dy * qy + dz * qz) / det;
      if (w < -1e-7 || u + w > 1.0000001) continue;
      const t = (vx * qx + vy * qy + vz * qz) / det;
      if (t <= 0.0525 || t >= limit) continue;
      limit = t;
      face = i / TRIANGLE_SIZE;
      floor = dy < 0 && Math.abs(uz * vx - ux * vz) >= Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx);
    }
  }
  return face < 0 ? null : { face, t: limit, floor };
}

const dead = (m) => !!(m?.isDead || m?.dead || m?.ghost);
const mounted = (m) => !dead(m) && !!(m?.isMounted || m?.equipment?.has?.(25));

export function createDioramaActions(scene, world) {
  let model, scenery, actors, ends, visible, serial, ground, subject, doors, leaves, tile;
  const fixtures = new Map();
  const bySerial = new Map();
  let lastQuery = -Infinity;
  const queried = new Map();
  function setScene(next, mesh) {
    model = next;
    scenery = indexMesh(mesh);
    scenery.serials = mesh.serials;
    doors = leaves = null;
    actors = serial = ground = subject = tile = null;
    fixtures.clear();
    bySerial.clear();
    // Only serial-bearing items can be used via double click. A static
    // decoration with identical art is still just scenery.
    for (const o of next.objects ?? []) {
      if (o.serial) bySerial.set(o.serial, o);
      // Loose goods have exact triangle ownership, including piles spread
      // over one cell. Their empty tile centre must still be walkable.
      if (o.serial && mesh.itemPoses?.has(o.serial)) continue;
      const key = o.x * 128 + o.z;
      const bucket = fixtures.get(key);
      if (bucket) bucket.push(o);
      else fixtures.set(key, [o]);
    }
  }
  function liveItem(o) {
    if (!o || model.map !== world.mapId) return;
    const item = world.items?.get(o.serial);
    if (
      !item ||
      item.parent ||
      item.hidden ||
      item.flags & 0x80 ||
      item.itemId !== o.id ||
      (item.map ?? world.mapId) !== world.mapId ||
      item.x !== model.ox + o.x ||
      item.y !== model.oz + o.z ||
      Math.abs((item.z ?? 0) - model.height - 7 * o.y) > 0.01
    )
      return;
    return item;
  }
  function fixture(x, y, z) {
    // Use only the first actual triangle hit. A more distant object must
    // never win a proximity search through a doorway or behind a wall.
    const bucket = fixtures.get(Math.round(x) * 128 + Math.round(z));
    let closest,
      score = Infinity;
    for (const o of bucket ?? []) {
      const reach = Math.max(Math.abs(o.x - x), Math.abs(o.z - z));
      const height = Math.max(0.31, (o.height ?? 0) / 7);
      if (reach > 0.483 || y < o.y + 0.012 || y > o.y + height + 0.23 || (o.serial && !liveItem(o))) continue;
      const d = Math.abs(y - o.y - height * 0.5) + reach;
      if (d < score) {
        score = d;
        closest = o;
      }
    }
    return closest;
  }
  function setActors(people, mesh) {
    actors = indexMesh(mesh, actors);
    ends = mesh.ends;
    actors.skip = ends[0]?.serial === world.player?.serial ? ends[0].end * TRIANGLE_SIZE : 0;
    visible = new Set(people.filter((p) => !p.self).map((p) => p.serial));
    serial = ground = subject = tile = null;
  }
  function setDoors(mesh) {
    doors = indexMesh(mesh, doors);
    leaves = mesh.ends;
    subject = null;
  }
  function mobile() {
    if (!serial || !visible.has(serial) || serial === world.player?.serial || model.map !== world.mapId)
      return;
    const m = world.mobiles.get(serial);
    if (m && !m.hidden && (m.map ?? world.mapId) === world.mapId) return m;
  }
  function inspect(m) {
    // A standard brief 0x34 supplies name and hits. Target selection and
    // combat remain explicit even when the reticle passes over a crowd.
    const now = performance.now();
    if (now - lastQuery > 350 && now - (queried.get(serial) ?? -Infinity) > 5000) {
      lastQuery = now;
      if (queried.size >= 128) queried.delete(queried.keys().next().value);
      queried.set(serial, now);
      net.send(buildStatusRequest(serial, 4));
    }
    const player = world.player;
    return {
      serial,
      kind: 'mobile',
      name: m.name || 'Unknown',
      hp: m.hp,
      hpMax: m.hpMax,
      dead: dead(m),
      distance: Math.max(Math.abs(m.x - player.x), Math.abs(m.y - player.y)),
    };
  }
  function distance(eye, dx, dy, dz, limit, owner) {
    const ray = intersect(scenery, eye, dx, dy, dz, limit);
    const leaf = intersect(doors, eye, dx, dy, dz, ray?.t ?? limit);
    if (leaf) return leaf.t;
    if (owner && ray && scenery.serials?.[ray.face] === owner) return limit;
    return ray?.t ?? limit;
  }
  function aim(eye, yaw, pitch, origin) {
    serial = ground = subject = tile = null;
    if (eye && world.player && model && model.map === world.mapId) {
      const dx = Math.sin(yaw) * Math.cos(pitch),
        dy = Math.sin(pitch),
        dz = -Math.cos(yaw) * Math.cos(pitch);
      const surface = intersect(scenery, eye, dx, dy, dz);
      const door = intersect(doors, eye, dx, dy, dz, surface?.t);
      const actor = intersect(actors, eye, dx, dy, dz, door?.t ?? surface?.t);
      const hit = actor ?? door ?? surface;
      let blocked = false;
      if (origin && origin !== eye && hit) {
        const x = eye.x + dx * hit.t - origin.x, y = eye.y + dy * hit.t - origin.y;
        const z = eye.z + dz * hit.t - origin.z, len = Math.hypot(x, y, z);
        blocked = len > 0.1 && distance(origin, x / len, y / len, z / len, len) < len - 0.06;
      }
      if (blocked) serial = null;
      else if (actor) serial = ends.find((row) => row.end > actor.face)?.serial;
      else if (door) subject = leaves.find((row) => row.end > door.face)?.object;
      else if (surface) {
        const exact = scenery.serials?.[surface.face];
        subject = exact
          ? bySerial.get(exact)
          : fixture(eye.x + dx * surface.t, eye.y + dy * surface.t, eye.z + dz * surface.t);
      }
      // Do not leak a ground pick through a creature when the user aims
      // at a mobile, even if it despawns before the input is dispatched.
      if (subject && !subject.serial) {
        tile = { serial: 0, graphic: subject.id, x: model.ox + subject.x, y: model.oz + subject.z,
          z: model.height + Math.round(7 * subject.y) };
      }
      if (!blocked && !actor && !door && surface?.floor) {
        const x = Math.round(eye.x + dx * surface.t),
          z = Math.round(eye.z + dz * surface.t);
        const h = model.half;
        const tile = model.ground[(x + h) * (h * 2 + 2) + z + h];
        if (Math.abs(x) <= h && Math.abs(z) <= h && tile?.known) {
          const y = eye.y + dy * surface.t;
          ground = { x: model.ox + x, y: model.oz + z, z: model.height + Math.round(y * 7) };
          if (subject && /\b(floor|path|paving|pavement|cobblestones?)\b/.test(subject.name)) subject = null;
          else if (subject?.serial) ground = null;
        }
      }
    }
    const m = mobile(),
      item = liveItem(subject);
    const eq = world.player?.equipment;
    return {
      target: m
        ? inspect(m)
        : item
          ? {
              kind: 'item',
              serial: subject.serial,
              name: item.name || subject.name || 'Object',
              distance: Math.max(Math.abs(item.x - world.player.x), Math.abs(item.y - world.player.y)),
            }
          : null,
      archery: archeryItem(eq?.get?.(1)) || archeryItem(eq?.get?.(2)),
      ground,
      tile,
      prompt: targetManager.active
        ? (['object', 'position', 'multi'][targetManager.cursorType] ?? null)
        : null,
      flag: targetManager.active ? targetManager.flag : 0,
      war: !!world.player?.warMode,
      mounted: mounted(world.player),
    };
  }
  function perform(kind, spellId, school = 'Magery') {
    const p = world.player;
    if (!p) return 'No character in the world.';
    const tm = targetManager;
    const m = mobile(),
      item = liveItem(subject);
    if (kind === 'cancel') {
      if (!tm.active) return 'No target requested.';
      tm.cancel();
      return 'Target cancelled.';
    }
    if (kind === 'last') {
      if (!tm.active || tm.cursorType === CursorType.Multi) return 'Wait for a target prompt.';
      const last = tm.lastTarget?.serial;
      const mob = world.mobiles.get(last);
      if (!mob || !visible?.has(last) || mob.hidden || model?.map !== world.mapId) return 'Last target unavailable.';
      tm.pickEntity({ serial: last, x: mob.x, y: mob.y, z: mob.z, graphic: mob.body });
      return 'Last target requested.';
    }
    if (kind === 'pick' || kind === 'ground' || kind === 'self') {
      if (!tm.active) return 'Wait for a target prompt.';
      if (tm.cursorType === CursorType.Multi) {
        if (kind !== 'ground' || !ground || model.map !== world.mapId) return 'Aim down and confirm placement with G.';
        tm.pickPosition(ground.x, ground.y, ground.z);
        return 'Placement requested.';
      }
      if (kind === 'self') {
        tm.pickSelf(p.serial);
        return 'Targeted yourself.';
      }
      if (kind === 'pick' && m) {
        tm.pickEntity({ serial, x: m.x, y: m.y, z: m.z, graphic: m.body });
        return 'Targeted ' + (m.name || 'creature') + '.';
      }
      if (kind === 'pick' && item) {
        tm.pickEntity({ serial: subject.serial, x: item.x, y: item.y, z: item.z, graphic: item.itemId });
        return 'Targeted ' + (item.name || subject.name || 'object') + '.';
      }
      if (kind === 'pick' && tile && model.map === world.mapId) {
        tm.pickEntity(tile);
        return 'Targeted scenery.';
      }
      if (tm.cursorType !== CursorType.Position) return 'Aim at a character or an object.';
      if (!ground || model.map !== world.mapId) return 'Aim down at visible ground.';
      tm.pickPosition(ground.x, ground.y, ground.z);
      return 'Targeted ground.';
    }
    if (tm.active) return 'Resolve or cancel the current target first.';
    if (kind === 'war') {
      const was = p.warMode;
      macroManager.run([{ kind: 'toggle-war' }]);
      return was ? 'Peace mode.' : 'War mode.';
    }
    if (kind === 'dismount') {
      if (!mounted(p)) return 'You are on foot.';
      scene._sendWorldUse(p.serial);
      return 'Dismount requested.';
    }
    if (kind === 'use') {
      if (item) {
        scene._sendWorldUse(subject.serial);
        return 'Using ' + (item.name || subject.name || 'object') + '.';
      }
      if (!m) return 'Aim at a character, mount or object.';
      scene._sendWorldUse(serial);
      return 'Interacting with ' + (m.name || 'creature') + '.';
    }
    if (dead(p)) return 'You are a ghost.';
    if (kind === 'attack') {
      if (!m || dead(m)) return 'Aim at a living target.';
      if (!p.warMode) macroManager.run([{ kind: 'toggle-war' }]);
      tm.setLastTarget(serial);
      bus.emit('diorama:attack-target', { serial });
      return 'Attack requested.';
    }
    if (kind === 'cast') {
      const spell = schools.get(school)?.find((s) => s.id === Number(spellId));
      if (!spell) return 'Choose a spell from this school.';
      macroManager.run([{ kind: 'cast', arg: String(spell.id) }]);
      return spell.name + ' requested.';
    }
    return 'Unknown action.';
  }
  return {
    setScene,
    setActors,
    setDoors,
    distance,
    aim,
    perform,
    clearActors() {
      actors = serial = ground = subject = tile = null;
    },
  };
}
