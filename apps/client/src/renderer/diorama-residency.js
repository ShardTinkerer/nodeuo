// Bound speculative work to an adjacent strip in the direction of travel.
// Map blocks only. Actor lists and dynamic items always come from the shard.
export function aheadStrip(origin, player) {
  const dx = player.x - origin.ox,
    dz = player.y - origin.oz;
  if ((!dx && !dz) || Math.max(Math.abs(dx), Math.abs(dz)) > 9) return [];
  const x = Math.sign(dx) * 8,
    z = Math.sign(dz) * 8,
    result = [];
  const fromX = (origin.ox - origin.half) >> 3,
    toX = (origin.ox + origin.half + 1) >> 3;
  const fromY = (origin.oz - origin.half) >> 3,
    toY = (origin.oz + origin.half + 1) >> 3;
  for (let i = fromX + (x >> 3); i <= toX + (x >> 3); i++)
    for (let j = fromY + (z >> 3); j <= toY + (z >> 3); j++) {
      if (i < 0 || j < 0 || (i >= fromX && i <= toX && j >= fromY && j <= toY)) continue;
      const cost = (i * 8 + 4 - player.x - x) ** 2 + (j * 8 + 4 - player.y - z) ** 2;
      result.push({ i, j, cost });
    }
  return result.sort((a, b) => a.cost - b.cost);
}

export function aheadLoader(assets, stats) {
  let prior,
    at = 0,
    head = 0,
    running = 0,
    key = '',
    strip = [];
  return (origin, p, now) => {
    if (!origin || !p || now < at || running || !assets.fetchBlock || !assets.fetchStatics) return;
    at = now + 95;
    const stamp = Math.sign(p.x - origin.ox) + ',' + Math.sign(p.y - origin.oz);
    if (prior !== origin || key !== stamp) {
      prior = origin;
      key = stamp;
      head = 0;
      strip = aheadStrip(origin, p);
    }
    const map = origin.map;
    function request(fn, i, j) {
      running++;
      stats.prefetched++;
      Promise.resolve()
        .then(() => fn.call(assets, i, j, map))
        .catch(() => {
          stats.prefetchErrors++;
        })
        .finally(() => running--);
    }
    while (head < strip.length && running < 3) {
      const { i, j } = strip[head++];
      if (!assets.landAt?.(i * 8, j * 8, map)) request(assets.fetchBlock, i, j);
      if (!assets.staticsAt?.(i, j, map)) request(assets.fetchStatics, i, j);
    }
  };
}

// Reuse the last idle pose behind the player. Keep the model available to
// picking, shadows and water. A turn, gear edit, action or movement wins.
export function idlePoseCache() {
  let poses = new Map(),
    cell;
  return (list, now, model, view, stats) => {
    if (!view || model !== cell) poses.clear();
    cell = model;
    if (!view) return list;
    const next = new Map(),
      { eye, yaw } = view,
      sa = Math.sin(yaw),
      ca = Math.cos(yaw);
    const result = list.map((m) => {
      const x = m.x - eye.x,
        z = m.z - eye.z;
      if (
        x * x + z * z < (stats.easeActors ? 36 : 81) ||
        (!stats.easeActors && x * sa - z * ca > -4) ||
        m.focused ||
        m.attentive ||
        m.talking ||
        m.flinch ||
        m.warMode ||
        m.action ||
        m.stride ||
        m.equip ||
        m.lift ||
        m.enrage ||
        m.ghost ||
        m.fall != null ||
        m.self
      )
        return m;
      const prev = poses.get(m.serial);
      const key = JSON.stringify([
        m.x,
        m.y,
        m.z,
        m.body,
        m.hue,
        m.gear,
        m.warMode,
        m.dir ?? m.direction,
        m.activity,
        m.mounted,
        m.pack,
        m.color,
        m.detailTier,
      ]);
      if (prev && prev.key === key && now >= prev.at && now - prev.at < (stats.easeActors ? 450 : 300)) {
        next.set(m.serial, prev);
        stats.reusedPoses++;
        return prev.pose;
      }
      next.set(m.serial, { key, at: now, pose: m });
      return m;
    });
    poses = next;
    return result;
  };
}

// A portable lower bound, not a graphics driver query. Count the allocated
// main vertex buffers, material mip pyramid, shadow map, mirror, far mesh,
// and one colour/depth pair for the canvas. Exclude driver/MSAA copies.
export function trackedBytes(s) {
  return (
    (s.vertexCapacity || 0) +
    (s.vistaBytes || 0) +
    Math.ceil(((s.materialSize ?? 256) ** 2 * 4 * 10 * 4) / 3) +
    (s.shadowSize ?? 1536) ** 2 * 4 +
    (s.reflections ? 512 * 320 * 6 : 0) +
    (s.width || 0) * (s.height || 0) * 8
  );
}

// Choose persistent allocations before uploading a sheet. The canvas,
// pose and draw policies remain independent of this device estimate.
export function deviceBudget(memoryGB, maxTextureSize) {
  if ((memoryGB > 0 && memoryGB <= 2) || maxTextureSize < 4096)
    return { resourceProfile: 'compact', materialSize: 128, shadowSize: 768 };
  if ((memoryGB > 0 && memoryGB <= 4) || maxTextureSize < 8192)
    return { resourceProfile: 'balanced', materialSize: 256, shadowSize: 1024 };
  return { resourceProfile: 'full', materialSize: 256, shadowSize: 1536 };
}

export function weatherBudget(stats, base) {
  if (stats.quality !== 'auto') return base;
  const pressure = stats.pressure ? 0.48 : stats.easeMirrors ? 0.62 : stats.easeActors ? 0.87 : 1;
  const limit = stats.resourceProfile === 'compact' ? 0.65 : stats.resourceProfile === 'balanced' ? 1 : 1.5;
  return Math.min(limit, base * pressure);
}
export function gpuEnvelope(s, deviceGB) {
  const cap = deviceGB && deviceGB <= 4 ? 64 : 112;
  const bytes = trackedBytes(s);
  s.trackedBytes = bytes;
  s.peakTrackedBytes = Math.max(s.peakTrackedBytes || 0, bytes);
  s.softLimitBytes = cap * 1048576;
  const underPressure = bytes > s.softLimitBytes;
  if (underPressure) s.pressure = true;
  else if (bytes < s.softLimitBytes * 0.77) s.pressure = false;
  return !!s.pressure;
}
