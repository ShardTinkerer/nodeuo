import { noise } from './diorama-ground.js';

const canopy =
  /(?:^|[ _])(?:tree|trunk|pine|palm)(?:$|[ _])|^(?:oak|willow|cypress|birch|maple|cedar|yew|tropical|japanese maple(?: south| east)?)$/i;
const cut =
  /dead|bare|burnt|potted|stump|blossom|sapling|leaves|needles|bonsai|mini|pillow|xmas|holiday|coral|mosaic|bolete|terrain|hair|christmas|of life/i;
export const canopyTree = (name) => canopy.test(name) && !cut.test(name);
const cell = (x, z) => ((z + 32) * 64 + x + 32) * 4;

// Seed from an exposed, level patch of real forest floor near a canopy.
// This pass never adds statics, lights or collision. Reserve most of the
// existing meadow instance budget for ordinary grass and wildflowers.
export function woodlandSeeds(model, field, result) {
  const half = model.half;
  if (!half || model.underground || !field) return;
  const stride = half * 2 + 2;
  const used = new Set(),
    trees = new Set();
  const max = result.length + 136 * 4;
  for (const t of model.objects ?? []) {
    if (
      t.hidden ||
      !canopyTree(t.name) ||
      !Number.isInteger(t.x) ||
      !Number.isInteger(t.z) ||
      t.x * t.x + t.z * t.z > 240
    )
      continue;
    const i = cell(t.x, t.z);
    if (trees.has(i) || field[i + 2] || field[i + 3] === 255) continue;
    trees.add(i);
    const tx = t.x + (model.ox ?? 0),
      tz = t.z + (model.oz ?? 0);
    if (!/pine|cedar/.test(t.name) && noise(tx + 7, tz - 38) > 0.24) result.push(t.x, t.y, t.z, 4);
    for (let j = 0; j < 4 && result.length < max; j++) {
      const x = t.x + [1, 0, -1, 0][j],
        z = t.z + [0, 1, 0, -1][j];
      if (Math.abs(x) > half || Math.abs(z) > half) continue;
      const k = cell(x, z);
      if (used.has(k) || field[k + 2] || field[k + 3] === 255 || (field[k] !== 12 && field[k] !== 14))
        continue;
      const index = (x + half) * stride + z + half;
      const ground = model.ground[index];
      if (
        !ground?.known ||
        Math.abs(ground.y - t.y) > 0.48 ||
        [1, stride, stride + 1].some(
          (off) => !model.ground[index + off]?.known || model.ground[index + off].y !== ground.y,
        )
      )
        continue;
      const rx = x + (model.ox ?? 0),
        rz = z + (model.oz ?? 0);
      const n = noise(rx + 49, rz + 93);
      if (n < 0.192) continue;
      used.add(k);
      const motif = n < 0.516 ? 10 : n > 0.883 ? 12 : 11;
      result.push(
        x + (noise(rx + 33, rz) - 0.5) * 0.24,
        ground.y + 0.016,
        z + (noise(rx, rz + 11) - 0.5) * 0.24,
        motif,
      );
    }
    if (result.length >= max) break;
  }
}

// Ambient silhouettes react to the visible player alone. Keep world-space
// positions so a stream rebase cannot manufacture a second take-off.
export function woodlandFlight() {
  let lastX,
    lastZ,
    lastAt = -Infinity,
    ox = 0,
    oz = 0,
    base = 0,
    map,
    burst;
  function reset() {
    lastX = lastZ = burst = undefined;
    lastAt = -Infinity;
  }
  function rebase(model) {
    if (model.map !== map) reset();
    map = model.map;
    ox = model.ox ?? 0;
    oz = model.oz ?? 0;
    base = (model.height ?? 0) / 7;
  }
  function sample(view, terrain, soil, out, count, limit) {
    const actor = view.playerFigure,
      now = view.time;
    if (
      !actor ||
      !Number.isFinite(actor.x + actor.y + actor.z + now) ||
      actor.ghost ||
      view.still ||
      view.dead ||
      view.night > 0.7 ||
      view.climate?.storm > 0.62 ||
      !terrain ||
      !soil
    ) {
      reset();
      return count;
    }
    const px = actor.x + ox,
      pz = actor.z + oz;
    const travel = (px - lastX) ** 2 + (pz - lastZ) ** 2;
    if (lastX == null || travel > 6.25 || now < lastAt) {
      lastX = px;
      lastZ = pz;
      burst = undefined;
      return count;
    }
    if (travel > 0.047) {
      if (now - lastAt > 8400) {
        const cx = Math.round(actor.x),
          cz = Math.round(actor.z);
        let nearest = 5.75;
        for (let x = cx - 2; x <= cx + 2; x++)
          for (let z = cz - 2; z <= cz + 2; z++) {
            if (Math.abs(x) > 26 || Math.abs(z) > 26) continue;
            const k = cell(x, z);
            if (
              terrain[k + 2] !== 86 ||
              soil[k + 2] ||
              !terrain[k] ||
              Math.abs(actor.y - (terrain[k] - 128) / 7) > 0.82
            )
              continue;
            const dist = (actor.x - x) ** 2 + (actor.z - z) ** 2;
            const before = (lastX - x - ox) ** 2 + (lastZ - z - oz) ** 2;
            if (dist >= nearest || before <= 5.75) continue;
            nearest = dist;
            lastAt = now;
            burst = {
              x: x + ox,
              z: z + oz,
              y: (terrain[k + 1] - 128) / 7 + base - 0.32,
              dir: Math.round((Math.atan2(z - actor.z, x - actor.x) * 128) / Math.PI),
            };
          }
      }
      lastX = px;
      lastZ = pz;
    }
    if (!burst) return count;
    const elapsed = now - lastAt;
    if (elapsed > 2310 || elapsed < 0) {
      burst = undefined;
      return count;
    }
    for (let j = 0; j < 3 && count < limit; j++) {
      const age = (elapsed - j * 111) / 2040;
      if (age < 0 || age >= 1) continue;
      const k = count++ * 4;
      out[k] = burst.x - ox + 0.17 * j;
      out[k + 1] = burst.y - base - 0.086 * j;
      out[k + 2] = burst.z - oz - 0.16 * j;
      out[k + 3] = 28 + 64 * (Math.floor(age * 1023) + 1024 * ((burst.dir + 12 * (j - 1)) & 255));
    }
    return count;
  }
  return {
    sample,
    rebase,
    reset,
    get active() {
      return !!burst;
    },
  };
}
