// RG8 trail map: pressure and local elevation, sampled in both the
// ground fragment pass and the grass vertex pass. This is purely local:
// remembered marks never persist to disk or alter the shard map.
const size = 256;
const width = 10;
const texels = size / width;
const maxTracks = 72;
const maxActors = 10;
const stampPeriod = 1000 / 12;

function raster(bytes, cx, cz, track, pressure, reference) {
  const x = (track.x - cx) * texels + size / 2 - 0.5,
    z = (track.z - cz) * texels + size / 2 - 0.5;
  if (x < -6 || z < -6 || x > size + 5 || z > size + 5) return;
  const minX = Math.max(0, Math.floor(x) - 6),
    maxX = Math.min(size - 1, Math.ceil(x) + 6);
  const minZ = Math.max(0, Math.floor(z) - 6),
    maxZ = Math.min(size - 1, Math.ceil(z) + 6);
  const step = Math.round((track.y - reference) * 7) + 128;
  if (step <= 0 || step > 255) return;
  for (let j = minZ; j <= maxZ; j++)
    for (let i = minX; i <= maxX; i++) {
      const u = ((i - x) * track.dz - (j - z) * track.dx) / texels;
      const v = ((i - x) * track.dx + (j - z) * track.dz) / texels;
      let f;
      if (track.hoof) {
        const radial = Math.sqrt(u * u + v * v * 0.78);
        f = Math.min(1.38 - Math.abs(radial - 0.089) * 25, (v + 0.078) * 34 + Math.abs(u) * 10);
      } else {
        const heel = u * u * 324 + (v + 0.088) ** 2 * 403;
        const toe = (u - 0.011 * track.side) ** 2 * 195 + (v - 0.058) ** 2 * 117;
        f = 1.48 - 1.11 * Math.min(heel, toe);
      }
      if (f <= 0) continue;
      const k = (j * size + i) * 2,
        value = Math.round(pressure * Math.min(1, f));
      if (bytes[k] >= value) continue;
      bytes[k] = value;
      // Premultiply elevation so bilinear filtering preserves depth at edges.
      bytes[k + 1] = Math.round((step * value) / 255);
    }
}
export function createTrails() {
  const actors = new Map(),
    marks = [];
  const data = new Uint8Array(size * size * 2),
    uniform = new Float32Array(4);
  let currentMap,
    ox = 0,
    oz = 0,
    ground = 0,
    cx = 0,
    cz = 0,
    last = -Infinity,
    previous = -Infinity;
  let changed = false,
    active = false,
    player;
  function reset() {
    actors.clear();
    marks.length = 0;
    uniform.fill(0);
    active = changed = false;
    player = undefined;
    previous = last = -Infinity;
  }
  function rebase(model) {
    if (model.map !== currentMap || Math.hypot((model.ox ?? 0) - ox, (model.oz ?? 0) - oz) > 13) reset();
    currentMap = model.map;
    ox = model.ox ?? 0;
    oz = model.oz ?? 0;
    ground = (model.height ?? 0) / 7;
    last = -Infinity;
    changed = true;
  }
  function visit(m, key, now) {
    if (!m || m.ghost || m.hidden || !Number.isFinite(m.x + m.y + m.z)) return;
    const x = m.x + ox,
      z = m.z + oz,
      y = m.y + ground;
    const hoof = !!m.mounted || m.species === 'horse';
    if (m.humanoid === false && !hoof) return;
    let a = actors.get(key);
    if (!a || hoof !== a.hoof || now - a.at > 1200) {
      actors.set(key, { x, z, y, at: now, hoof, side: 1 });
      return;
    }
    a.at = now;
    let dx = x - a.x,
      dz = z - a.z;
    const d = Math.hypot(dx, dz),
      step = hoof ? 0.763 : 0.535;
    if (d > 2.25 || Math.abs(y - a.y) > 0.785) {
      a.x = x;
      a.z = z;
      a.y = y;
      return;
    }
    // A turn back over an exact step can lose a few ulps when converting
    // between large shard coordinates and the local scene origin.
    if (d + 1e-8 < step) return;
    dx /= d;
    dz /= d;
    const total = Math.floor((d + 1e-8) / step);
    const dy = ((y - a.y) * step) / d;
    const mark = (side, offset) => {
      const w = side * (hoof ? 0.154 : 0.104);
      marks.push({
        x: a.x + dz * w + dx * offset,
        z: a.z - dx * w + dz * offset,
        y: a.y,
        dx,
        dz,
        side,
        hoof,
        at: now,
      });
      if (marks.length > maxTracks) marks.shift();
    };
    for (let i = 0; i < total; i++) {
      a.x += step * dx;
      a.z += step * dz;
      a.y += dy;
      a.side *= -1;
      mark(a.side, hoof ? 0.209 : 0);
      if (hoof) mark(-a.side, -0.239);
    }
    changed = true;
  }
  function frame(view, enabled = true) {
    const hero = view.playerFigure;
    const now = view.time ?? 0;
    if (
      !enabled ||
      view.still ||
      view.dead ||
      hero?.ghost ||
      !hero ||
      !Number.isFinite(hero.x + hero.y + hero.z)
    ) {
      if (active || actors.size) reset();
      return false;
    }
    if (now < previous || player !== hero.serial) reset();
    player = hero.serial;
    previous = now;
    const x = hero.x + ox,
      z = hero.z + oz;
    if (Math.abs(x - cx) > 1.21 || Math.abs(z - cz) > 1.21) {
      cx = Math.round(x);
      cz = Math.round(z);
      changed = true;
    }
    visit(hero, 'player', now);
    let used = 1;
    for (const m of view.travellers ?? []) {
      if (used === maxActors) break;
      if (
        (!m.humanoid && m.species !== 'horse') ||
        m.self ||
        !m.serial ||
        m.ghost ||
        m.hidden ||
        (m.x - hero.x) ** 2 + (m.z - hero.z) ** 2 > 21
      )
        continue;
      visit(m, m.serial, now);
      used++;
    }
    for (const [id, m] of actors) if (m.at !== now) actors.delete(id);
    // Fade as weather erodes the trail. Clip to the actual local elevation
    // so the roof of a tunnel cannot inherit tracks underneath it.
    if (now - last < stampPeriod * (changed ? 1 : 3) || (!changed && !active)) return false;
    last = now;
    changed = false;
    const duration = 14500 / (1 + 0.7 * (view.climate?.rain ?? 0) + 0.41 * (view.climate?.snow ?? 0));
    while (marks.length && now - marks[0].at > duration) marks.shift();
    uniform[0] = cx - ox;
    uniform[1] = cz - oz;
    uniform[2] = marks.length ? 1 : 0;
    uniform[3] = 1 / width;
    active = marks.length > 0;
    if (!active) return false;
    data.fill(0);
    for (const m of marks) {
      const remaining = 1 - (now - m.at) / duration;
      raster(data, cx, cz, m, Math.min(1, remaining * 1.193) * 255, ground);
    }
    return true;
  }
  // The same foot contacts drive stamps and a tiny transient particle batch.
  // Lift is local to the mark, so a moving camera never drags spray along.
  function puffs(out, now, field, floor, rain, snow, max = 32) {
    if (!field) return 0;
    let count = 0;
    for (let i = marks.length - 1; i >= 0 && count < max; i--) {
      const m = marks[i],
        age = (now - m.at) / 440;
      if (age >= 2.4) break;
      const x = m.x - ox,
        z = m.z - oz,
        y = m.y - ground;
      const k = 4 * ((Math.round(z) + 32) * 64 + Math.round(x) + 32);
      if (Math.abs(x) > 30 || Math.abs(z) > 30 || !floor[k] || Math.abs(y - (floor[k] - 128) / 7) > 0.49)
        continue;
      const soil = field[k];
      const wake = (soil === 2 || soil === 23) && field[k + 3] !== 255;
      if (age >= 1 && !wake) continue;
      if ((soil === 2 || soil === 23) && field[k + 3] === 255) continue;
      const kind =
        soil === 2 || soil === 23 || rain > 0.48
          ? 19
          : soil === 13 || snow > 0.44
            ? 20
            : soil === 14 || soil === 22
              ? 18
              : 0;
      if (!kind) continue;
      const samples = age >= 1 ? 0 : kind === 19 ? 5 : 2;
      for (let j = 0; j < samples && count < max; j++) {
        const n = count++ * 4;
        out[n] = x;
        out[n + 1] = y + 0.037;
        out[n + 2] = z;
        out[n + 3] =
          kind +
          64 *
            (Math.floor(Math.max(0, age) * 1023) + 1024 * ((j * 67 + Math.round(m.at) + m.side * 39) & 255));
      }
      if (wake && count < max) {
        // A widening ring drifts behind the foot. The final byte stores
        // travel direction for the local wake, independent of the camera.
        const n = count++ * 4;
        out[n] = x;
        out[n + 1] = y + 0.051;
        out[n + 2] = z;
        const facing = Math.round((Math.atan2(m.dz, m.dx) * 128) / Math.PI) & 255;
        out[n + 3] = 26 + 64 * (Math.floor(Math.max(0, age / 2.4) * 1023) + 1024 * facing);
      }
    }
    return count;
  }
  return {
    puffs,
    data,
    size,
    uniform,
    rebase,
    frame,
    reset,
    get active() {
      return active;
    },
    get count() {
      return marks.length;
    },
  };
}
