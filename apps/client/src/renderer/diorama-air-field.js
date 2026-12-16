// Compact world-space data for the weather and ground passes. The object
// list has already been filtered by the server's view and the scene sampler.
// Nothing in this layer adds collision, a pick target or a gameplay light.
import { canopyTree } from './diorama-woodland.js';
import { classify, noise } from './diorama-ground.js';
import { FLAG_WALL, FLAG_WINDOW, FLAG_ROOF, FLAG_LIGHT_SRC, FLAG_SURFACE } from '../shared/tiledata-flags.js';

export const atmosphereKinds = {
  smoke: 1,
  gutter: 2,
  spray: 3,
  shafts: 4,
  mist: 5,
  drips: 6,
  spores: 7,
  bat: 8,
  dust: 9,
  bubbles: 10,
  steam: 11,
  moth: 12,
  rainRing: 13,
  glints: 14,
  wingShadow: 15,
  dripRing: 16,
  pane: 17,
  // 18–20 are reserved for live footfall bursts.
  sunDust: 21,
  butterfly: 22,
  cinder: 23,
  gnat: 24,
  firefly: 25,
  wake: 26,
  sunbeam: 27,
  spark: 29,
  ash: 30,
  flock: 28,
};
const K = atmosphereKinds;
const axis = 64;
const cell = (x, z) => ((z + 32) * axis + x + 32) * 4;
const encode = (h) => Math.max(1, Math.min(255, Math.round(h * 7) + 128));
const floor = /floor|plank|boards|flagstone|paver|platform/;
const roof = /roof|shingles|thatch/;
const fungus = /^(?:mushroom|fungus|spore|fungi|toadstool)s?$/;
const crypt = /sarcophagus|coffin|tomb|skeleton|skull|ossuary|bones|crypt|grave/;
const hot = /lava|magma|volcanic|fire pit/;
const inside = (o) =>
  !o.hidden && Number.isInteger(o.x) && Number.isInteger(o.z) && Math.max(Math.abs(o.x), Math.abs(o.z)) < 31;

// Dungeon moods come from visible features, not a guessed shard name.
// Mixing their weights avoids changing the lighting on every tile step.
export function undergroundMood(model) {
  if (!model.underground) return 0;
  let wet = 0,
    mould = 0,
    ember = 0,
    tomb = 0;
  function weigh(o) {
    if (!inside(o)) return;
    const n = o.name ?? '';
    const f = 1 / (1 + (o.x * o.x + o.z * o.z) * 0.024);
    if (hot.test(n)) ember += f;
    else if (fungus.test(n) || n === 'acid') mould += f;
    else if (crypt.test(n)) tomb += f;
    else if (/water|marsh|swamp/.test(n)) wet += f;
  }
  for (const t of model.ground ?? []) weigh(t);
  for (const t of model.objects ?? []) weigh(t);
  if (ember > 0.39) return 3;
  if (mould > 0.33) return 2;
  if (tomb > 0.52) return 4;
  if (wet > 1.3) return 5;
  return 1;
}
export const moodNames = ['outdoors', 'limestone', 'fungal', 'volcanic', 'crypt', 'cistern'];

// R is the visible ground height, G is the top of a reflecting silhouette,
// B is its material family and A stores canopy and basin mist. Signed heights use
// UO elevation steps relative to this mesh. Missing samples stay zero.
export function airField(model, mesh = {}) {
  const field = new Uint8Array(64 * 64 * 4);
  const canopy = [],
    roofs = new Map(),
    stacks = new Map(),
    windows = [],
    spray = new Map(),
    spore = [],
    lamps = [];
  const mood = undergroundMood(model);
  const ox = model.ox ?? 0,
    oz = model.oz ?? 0;
  const seed = (x, z, s = 0) => noise(x + ox + 73 * s, z + oz - 179 * s);
  const buckets = Array.from({ length: 31 }, () => []);
  const add = (kind, x, y, z, phase, extra = 0) => {
    if (
      !Number.isFinite(x + y + z + phase + extra) ||
      Math.abs(x) > 23 ||
      Math.abs(z) > 23 ||
      Math.abs(y) > 18
    )
      return;
    const pool = buckets[kind];
    if (pool.length >= 256) return;
    // One static vec4 per instance. The last float is an exactly
    // representable 24-bit integer [aux:8 | phase:10 | type:6].
    const packed =
      kind + 64 * ((Math.floor(phase * 1024) & 1023) + 1024 * Math.max(0, Math.min(255, Math.round(extra))));
    pool.push({ x, y, z, packed, d: x * x + z * z });
  };
  const at = (x, z, fallback) => (field[cell(x, z)] ? (field[cell(x, z)] - 128) / 7 : fallback);
  for (const t of model.ground ?? [])
    if (inside(t) && t.known) {
      const i = cell(t.x, t.z);
      field[i] = encode(t.y);
    }
  let wind = false,
    trackable = false;
  function inspect(o) {
    if (!inside(o)) return;
    const { x, y, z, name = '', height = 0, flags = 0 } = o,
      i = cell(x, z);
    if (!Number.isFinite(y)) return;
    if (name === 'snow' || (o.id >= 0x17bd && o.id <= 0x17cc)) trackable = true;
    let h = y + height / 7;
    const stack = name === 'chimney' || name === 'smokestack';
    const isRoof = !stack && (flags & FLAG_ROOF || roof.test(name));
    const isFloor = (flags & FLAG_SURFACE && !o.layer && height <= 1) || floor.test(name);
    if (isFloor || name === 'water') {
      // Prefer the storey closest to the sampled player. Higher floors
      // must not receive tracks or puddle ripples from the ground level.
      if (!field[i] || Math.abs(y) < Math.abs((field[i] - 128) / 7)) field[i] = encode(y);
    }
    const phase = seed(x, z);
    if (/banner|flag$|signpost|\bsign$/.test(name) || (o.id >= 0xb95 && o.id <= 0xc0e)) wind = true;
    if (
      !o.hidden &&
      flags & FLAG_LIGHT_SRC &&
      /^(?:campfire|embers|fireplace|brazier)$/.test(name) &&
      x * x + z * z < 144 &&
      buckets[K.spark].length < 40
    ) {
      const lift = name === 'fireplace' ? 0.55 : name === 'brazier' ? Math.max(0.32, height / 7) : 0.23;
      for (let j = 0; j < 4; j++)
        add(K.spark, x, y + lift, z, seed(x, z, 24 + j), name === 'fireplace' ? 1 : 0);
      add(K.ash, x, y + lift, z, phase, name === 'fireplace' ? 1 : 0);
    }
    if (/spiderweb|small web|cobweb/.test(name)) wind = true;
    if (name === 'waterfall') {
      const prev = spray.get(i);
      if (!prev || prev.y > y) spray.set(i, o);
    }
    if (fungus.test(name)) spore.push(o);
    if (flags & FLAG_LIGHT_SRC && /torch|lamp|sconce|brazier|fireplace/.test(name))
      lamps.push({ x, y: y + Math.max(0.39, Math.min(2.42, height / 7)), z });
    if (stack) {
      h = y + Math.max(0.39, (height || 6) / 7);
      const old = stacks.get(i);
      if (!old || old.y < h) stacks.set(i, { x, y: h, z });
    }
    let kind = 0;
    if (isRoof) {
      const prev = roofs.get(i);
      if (!prev || prev.y < y) roofs.set(i, o);
      h = Math.max(y + 0.07, h);
      kind = 147;
    } else if (flags & FLAG_WINDOW || name.includes('window')) {
      if (!mesh.windows && height > 7) windows.push(o);
      kind = 240;
    } else if (canopyTree(name)) {
      if (height > 2 || name.includes('tree')) {
        h = y + Math.max(2.65, Math.min(5.83, height / 7 + 1.39));
        canopy.push({ x, y, z, phase });
        kind = 86;
        wind = true;
      }
    } else if ((flags & FLAG_WALL || /wall|pillar|stone arch/.test(name)) && height > 4) kind = 189;
    if (kind && field[i + 1] <= encode(h)) {
      field[i + 1] = encode(h);
      if (field[i + 2] !== 240) field[i + 2] = kind;
    }
    if (kind === 240) field[i + 2] = kind;
  }
  for (const o of model.objects ?? []) inspect(o);
  for (const house of model.houses ?? []) if (!house.boat) for (const o of house.tiles ?? []) inspect(o);
  if (!mood) {
    for (const { x, y, z, phase } of canopy) {
      if (Math.abs(x) > 27 || Math.abs(z) > 27) continue;
      for (let u = -3; u <= 3; u++)
        for (let v = -3; v <= 3; v++) {
          const i = cell(x + u, z + v) + 3;
          field[i] = Math.max(field[i], 225 - (u * u + v * v) * 21);
        }
      // Only a gap in the crown with an open, level landing gets a
      // sunbeam. Dense forests must still leave space for other effects.
      if (phase > 0.35 && phase < 0.69 && buckets[K.sunbeam].length < 20) {
        const edge = cell(x + 1, z + 1);
        const base = at(x + 1, z + 1, null);
        if (
          base != null &&
          Math.abs(base - y) < 0.59 &&
          !field[edge + 1] &&
          !mesh.field?.[edge + 2] &&
          !roofs.has(edge) &&
          !waterKind(mesh.field?.[edge])
        )
          add(K.sunbeam, x + 1, base + 0.058, z + 1, phase);
      }
      if (phase < 0.44) add(K.mist, x, at(x, z, y) + 0.43, z, phase);
      if (phase > 0.86) add(K.glints, x, y + 1.17, z, seed(x, z, 1));
    }
    for (const [i, t] of roofs) {
      const { x, y, z } = t;
      const n = seed(x, z, 3);
      if (n > 0.58) continue;
      const start = Math.floor(n * 7);
      for (let j = 0; j < 4; j++) {
        const d = (j + start) & 3,
          dx = [1, 0, -1, 0][d],
          dz = [0, 1, 0, -1][d];
        if (roofs.has(i + (dx + 64 * dz) * 4)) continue;
        const ground = at(x + dx, z + dz, null);
        if (ground == null || ground > y - 0.74 || field[cell(x + dx, z + dz) + 1] > encode(y - 0.4))
          continue;
        const u = x + dx * 0.571 + dz * (n - 0.28);
        const v = z + dz * 0.571 + dx * (n - 0.28);
        add(K.gutter, u, y - 0.037, v, n, Math.min(14, y - ground) * 16);
        break;
      }
    }
    for (const [i, { x, y, z }] of stacks) {
      const top = Math.max(y, roofs.get(i)?.y ?? y);
      for (let j = 0; j < 6; j++) add(K.smoke, x, top + 0.112, z, seed(x, z) + j / 6);
      if (seed(x, z, 38) > 0.37) add(K.cinder, x, top + 0.121, z, seed(x, z, 6));
    }
    for (const t of mesh.windows ?? windows) {
      const along = t.along ?? (t.axis === 'x' || (t.axis !== 'z' && field[cell(t.x + 1, t.z) + 1] > 0));
      const h = mesh.windows ? t.y : t.y + (t.height / 7) * 0.565;
      const x = t.x + (mesh.windows || along ? 0 : 0.5),
        z = t.z + (mesh.windows || !along ? 0 : 0.5);
      const q = seed(x, z);
      // Only real window panels supply glazing dimensions and tint. The
      // lower three bits preserve direction and the two roof probes.
      const pane = ((t.glass ?? 0) & 3) << 3;
      const aperture = t.glazing ? Math.min(7, Math.max(1, Math.round(t.glazing * 3))) << 5 : 0;
      let lighting = (along ? 1 : 0) | pane | aperture;
      // Only a covered storey receives interior motes. Check each side
      // independently, including windows in two-sided custom houses.
      for (const side of [-1, 1]) {
        const u = Math.round(x + (along ? 0 : side * 0.97)),
          v = Math.round(z + (along ? side * 0.97 : 0));
        const cellId = cell(u, v);
        const base = at(u, v, h - 1.6);
        const lid = mesh.field?.[cellId + 2];
        const ceiling = lid ? (lid - 128) / 7 : roofs.get(cellId)?.y;
        if (!(ceiling > h + 0.12 && h > base + 0.28 && h < base + 2.7)) continue;
        lighting |= side === 1 ? 2 : 4;
        if (x * x + z * z >= 144) continue;
        for (let i = 0; i < 6; i++) {
          const a = seed(u, v, 17 + i),
            b = seed(u, v, 25 + i);
          const height = base + 0.23 + (Math.min(ceiling - 0.22, h + 0.26) - base - 0.23) * b;
          const reach = 0.28 + 1.12 * seed(u, v, 31 + i);
          const lateral = (a - 0.5) * 0.622;
          const px = x + (along ? lateral : side * reach);
          const pz = z + (along ? side * reach : lateral);
          add(K.sunDust, px, height, pz, a, pane | (along ? 1 : 0) | (side === 1 ? 2 : 4));
        }
      }
      add(K.shafts, x, h, z, q, lighting);
      add(K.pane, x, h, z, q, lighting);
    }
    for (const l of lamps) if (seed(l.x, l.z, 16) < 0.51) add(K.moth, l.x, l.y, l.z, seed(l.x, l.z, 33));
  }
  for (const { x, y, z } of spray.values()) {
    const bottom = Math.max(y - 1.6, Math.min(y, at(x, z, y)));
    for (let i = 0; i < 3; i++) add(K.spray, x, bottom + 0.11, z, seed(x, z) + i / 3);
  }
  for (const { x, y, z } of spore) for (let i = 0; i < 5; i++) add(K.spores, x, y + 0.28, z, seed(x, z, i));
  for (const t of model.ground ?? []) {
    if (!t.known || !inside(t) || t.x * t.x + t.z * t.z > 240) continue;
    const { x, y, z } = t,
      i = cell(x, z);
    const phase = seed(x, z, 7);
    const material = mesh.field?.[i] ?? classify(t)[1];
    if ([2, 12, 13, 14, 22, 23].includes(material)) trackable = true;
    if (material === 12) wind = true;
    if (mood) {
      // Stay above walkable room floors and below the vaulted ceiling.
      if (field[i + 1] || material === 0 || Math.abs(y) > 1.7) continue;
      const base = at(x, z, y);
      if (phase < 0.027 && mood !== 3) {
        const h = 2.31 + seed(x, z, 5) * 0.93;
        add(K.drips, x, base, z, phase * 37, h * 32);
        add(K.dripRing, x, base + 0.027, z, phase * 37, h * 32);
      }
      if (phase > 0.94) add(mood === 2 ? K.spores : K.dust, x, base + 0.969, z, seed(x, z, 4));
      if (
        phase > 0.801 &&
        phase < 0.819 &&
        x * x + z * z < 132 &&
        mood !== 3 &&
        !field[i - 3] &&
        !field[i + 5] &&
        !field[i - 255] &&
        !field[i + 257] &&
        !waterKind(material)
      ) {
        const q = seed(x, z, 13);
        add(K.bat, x, base + 1.861, z, q);
        add(K.wingShadow, x, base + 0.041, z, q);
      }
      if (phase > 0.72 && phase < 0.754 && mood === 3) add(K.steam, x, base + 0.143, z, seed(x, z, 15));
    } else {
      if (material === 12 && phase > 0.956 && !field[i + 1] && !roofs.has(i) && !mesh.field?.[i + 2])
        add(K.butterfly, x, at(x, z, y) + 0.41, z, seed(x, z, 18));
      // Valley humidity shares the existing fog field. Only require a
      // second pass over near, open tiles, never over the full map.
      if (!field[i + 1] && !roofs.has(i) && !mesh.field?.[i + 2]) {
        const level = at(x, z, y);
        const dx = Math.min(at(x - 4, z, level), at(x + 4, z, level)) - level;
        const dz = Math.min(at(x, z - 4, level), at(x, z + 4, level)) - level;
        const basin = Math.min(1, Math.max(0, Math.max(dx, dz) - 0.31) * 0.72);
        field[i + 3] = Math.max(field[i + 3], Math.round(basin * 181));
        if (waterKind(material)) {
          field[i + 3] = Math.max(field[i + 3], 78);
          if (phase > 0.931) {
            for (let j = 0; j < 3; j++) add(K.gnat, x, level + 0.29, z, seed(x, z, 47 + j));
            add(K.firefly, x, level + 0.47, z, seed(x, z, 50));
          }
        }
      }
      if (waterKind(material) && phase < 0.038) add(K.bubbles, x, at(x, z, y) + 0.088, z, phase * 26);
      if (phase < 0.258 && Math.abs(y) < 3.5 && !field[i + 1] && !roofs.has(i)) {
        const px = x + (seed(x, z, 8) - 0.5) * 0.63,
          pz = z + (seed(x, z, 9) - 0.5) * 0.63;
        if (material === 2 || material === 11 || material === 14 || material === 23)
          add(K.rainRing, px, at(x, z, y) + 0.047, pz, phase * 3.88);
      }
    }
  }
  // Weighted round robin keeps every effect represented on mobile, while
  // a massive roof or waterfall still has a hard upper bound on instances.
  const groups = buckets.filter((group) => group.length);
  const max = 384,
    output = new Float32Array(max * 4);
  let length = 0;
  for (const group of groups) group.sort((a, b) => a.d - b.d);
  for (let row = 0; row < 256 && length < output.length; row++) {
    const start = length;
    for (const group of groups) {
      const t = group[row];
      if (!t) continue;
      output[length++] = t.x;
      output[length++] = t.y;
      output[length++] = t.z;
      output[length++] = t.packed;
      if (length === output.length) break;
    }
    if (length === start) break;
  }
  const always =
    wind ||
    buckets[K.spark].length > 0 ||
    mood ||
    buckets[K.gnat].length > 0 ||
    spray.size > 0 ||
    stacks.size > 0 ||
    spore.length > 0 ||
    buckets[K.shafts].length > 0;
  return { field, instances: output.subarray(0, length), mood, trackable, always: !!always };
}
const waterKind = (m) => m === 2 || m === 23;
