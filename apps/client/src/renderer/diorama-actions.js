import { macroManager } from '../managers/macro-manager.js';
import { CursorType, targetManager } from '../managers/target-manager.js';
import { net } from '../net/net-client.js';
import { buildStatusRequest } from '../net/outgoing.js';
import { MAGERY_SPELLS as MAGERY } from '../ui/gumps/spell-data.js';
import { STRIDE, TRIANGLE_SIZE } from './diorama-geometry.js';

export { MAGERY };

// Mesh primitives are emitted in local groups (one building, tree, limb...).
// Reject batches of faces with a slab test before doing exact ray tests.
// The index borrows the GPU upload array. It never copies vertex data.
const BATCH = 48 * TRIANGLE_SIZE;
function indexMesh({ data }) {
  const boxes = new Float32Array(Math.ceil(data.length / BATCH) * 6);
  for (let i = 0, k = 0; i < data.length; i += BATCH, k += 6) {
    let a = Infinity,
      b = Infinity,
      c = Infinity,
      d = -Infinity,
      e = -Infinity,
      f = -Infinity;
    for (let j = i, end = Math.min(i + BATCH, data.length); j < end; j += STRIDE) {
      const x = data[j],
        y = data[j + 1],
        z = data[j + 2];
      a = Math.min(a, x);
      b = Math.min(b, y);
      c = Math.min(c, z);
      d = Math.max(d, x);
      e = Math.max(e, y);
      f = Math.max(f, z);
    }
    boxes[k] = a;
    boxes[k + 1] = b;
    boxes[k + 2] = c;
    boxes[k + 3] = d;
    boxes[k + 4] = e;
    boxes[k + 5] = f;
  }
  return { data, boxes };
}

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
    for (let i = start, end = Math.min(start + BATCH, v.length); i < end; i += TRIANGLE_SIZE) {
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
  let model, scenery, actors, ends, visible, serial, ground;
  let lastQuery = -Infinity;
  const queried = new Map();
  function setScene(next, mesh) {
    model = next;
    scenery = indexMesh(mesh);
    actors = serial = ground = null;
  }
  function setActors(people, mesh) {
    actors = indexMesh(mesh);
    ends = mesh.ends;
    visible = new Set(people.filter((p) => !p.self).map((p) => p.serial));
    serial = ground = null;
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
      name: m.name || 'Unknown',
      hp: m.hp,
      hpMax: m.hpMax,
      dead: dead(m),
      distance: Math.max(Math.abs(m.x - player.x), Math.abs(m.y - player.y)),
    };
  }
  function aim(eye, yaw, pitch) {
    serial = ground = null;
    if (eye && world.player && model && model.map === world.mapId) {
      const dx = Math.sin(yaw) * Math.cos(pitch),
        dy = Math.sin(pitch),
        dz = -Math.cos(yaw) * Math.cos(pitch);
      const surface = intersect(scenery, eye, dx, dy, dz);
      const actor = intersect(actors, eye, dx, dy, dz, surface?.t);
      if (actor) serial = ends.find((row) => row.end > actor.face)?.serial;
      // Do not leak a ground pick through a creature when the user aims
      // at a mobile, even if it despawns before the input is dispatched.
      if (!actor && surface?.floor) {
        const x = Math.round(eye.x + dx * surface.t),
          z = Math.round(eye.z + dz * surface.t);
        const h = model.half;
        const tile = model.ground[(x + h) * (h * 2 + 2) + z + h];
        if (Math.abs(x) <= h && Math.abs(z) <= h && tile?.known) {
          const y = eye.y + dy * surface.t;
          ground = { x: model.ox + x, y: model.oz + z, z: model.height + Math.round(y * 7) };
        }
      }
    }
    const m = mobile();
    return {
      target: m ? inspect(m) : null,
      ground,
      prompt: targetManager.active
        ? (['object', 'position', 'multi'][targetManager.cursorType] ?? null)
        : null,
      flag: targetManager.active ? targetManager.flag : 0,
      war: !!world.player?.warMode,
      mounted: mounted(world.player),
    };
  }
  function perform(kind, spellId) {
    const p = world.player;
    if (!p) return 'No character in the world.';
    const tm = targetManager;
    const m = mobile();
    if (kind === 'cancel') {
      if (!tm.active) return 'No target requested.';
      tm.cancel();
      return 'Target cancelled.';
    }
    if (kind === 'pick' || kind === 'ground' || kind === 'self') {
      if (!tm.active) return 'Wait for a target prompt.';
      if (tm.cursorType === CursorType.Multi) return 'Place structures in the isometric view.';
      if (kind === 'self') {
        tm.pickSelf(p.serial);
        return 'Targeted yourself.';
      }
      if (kind === 'pick' && m) {
        tm.pickEntity({ serial, x: m.x, y: m.y, z: m.z, graphic: m.body });
        return 'Targeted ' + (m.name || 'creature') + '.';
      }
      if (tm.cursorType !== CursorType.Position)
        return 'Aim at a character or use the isometric view for items.';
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
      if (!m) return 'Aim at a character or mount.';
      scene._sendWorldUse(serial);
      return 'Interacting with ' + (m.name || 'creature') + '.';
    }
    if (dead(p)) return 'You are a ghost.';
    if (kind === 'attack') {
      if (!m || dead(m)) return 'Aim at a living target.';
      if (!p.warMode) macroManager.run([{ kind: 'toggle-war' }]);
      tm.setLastTarget(serial);
      return 'Attack requested.';
    }
    if (kind === 'cast') {
      const spell = MAGERY.find((s) => s.id === Number(spellId));
      if (!spell) return 'Choose a Magery spell.';
      macroManager.run([{ kind: 'cast', arg: String(spell.id) }]);
      return spell.name + ' requested.';
    }
    return 'Unknown action.';
  }
  return { setScene, setActors, aim, perform };
}
