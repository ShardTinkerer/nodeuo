// A shared half of the MakeHuman hm08 head. No requests, per-shard assets
// or changes to the UO body table. See tools/audit/bake-heads.mjs.
import { blocks, landmarks } from './head-data.js';
const HEIGHT = 1.5973;
const base = [];
const levels = [];
const cache = new Map();
const vermilion = new Set(landmarks.vermilion);
const innerLip = new Set(landmarks.mouth);
const edge = new Set(landmarks.lid);
function unpack(id) {
  const b = atob(blocks[id]);
  const out = new Int16Array(b.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = b.charCodeAt(2 * i) | (b.charCodeAt(2 * i + 1) << 8);
  return out;
}
function topology(lod) {
  const indices = unpack(lod + 3);
  const used = Uint16Array.from(new Set(indices));
  const order = new Uint8Array(used.length ? Math.max(...used) + 1 : 0);
  order.fill(100);
  for (const id of edge) order[id] = 0;
  // Color follows concentric rings of the lip and eyelid through simplification.
  for (let step = 0; step < 5; step++) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      if (Math.min(order[a], order[b], order[c]) !== step) continue;
      order[a] = Math.min(order[a], step + 1);
      order[b] = Math.min(order[b], step + 1);
      order[c] = Math.min(order[c], step + 1);
    }
  }
  return { indices, used, order };
}
const ramp = (x) => Math.min(1, Math.max(0, x));
const band = (x, w) => ramp(1 - Math.abs(x) / w);
function complexion(skin, red, green, blue) {
  return (
    (Math.min(255, (skin >> 16) * red) << 16) |
    (Math.min(255, ((skin >> 8) & 255) * green) << 8) |
    Math.min(255, (skin & 255) * blue)
  );
}
function surface(lod, shape, skin, elf, demon, feminine, expression) {
  const { age, brow, purse, press, drop, bite, blink } = expression;
  const { indices, used, order } = (levels[lod] ??= topology(lod));
  const young = feminine ? 1 : 0;
  const a = (base[young] ??= unpack(young));
  const b = (base[young + 2] ??= unpack(young + 2));
  const points = new Array(order.length);
  const offsets = [];
  const materials = new Uint8Array(indices.length / 3);
  const jaw = shape.jaw / (feminine ? 0.065 : 0.078);
  const chin = shape.chin / (feminine ? 0.043 : 0.055);
  const nose = shape.nose - (feminine ? 0.022 : 0.027);
  const width = shape.mouth / 0.029;
  for (const id of used) {
    const i = id * 3;
    let x = (a[i] + age * (b[i] - a[i])) * 0.00001;
    let h = (a[i + 1] + age * (b[i + 1] - a[i + 1])) * 0.00001;
    let z = (a[i + 2] + age * (b[i + 2] - a[i + 2])) * 0.00001;
    const cheek = band(h + 0.035, 0.046) * band(x - 0.05, 0.039) * ramp((z - 0.045) * 32);
    const mask = ramp((z - 0.058) * 29);
    const lips = band(h + 0.073, 0.027) * ramp((0.052 - x) * 50) * mask;
    const lower = ramp((-h - 0.063) * 38);
    const lip = vermilion.has(id);
    const lipEdge = innerLip.has(id);
    const mouthHeight = h + 0.074;
    const socket = band(x - 0.037, 0.034) * band(h, 0.019) * mask;
    const taper = band(h + 0.085, 0.057);
    const ridge = band(h - 0.021, 0.019) * ramp((0.086 - x) * 24) * mask;
    const noseWeight = band(x, 0.022) * band(h + 0.04, 0.04) * mask;
    const aperture = lipEdge && landmarks.mouth.indexOf(id) < 8;
    const chinWeight = ramp((-h - 0.082) * 34);
    const ear = ramp((x - 0.088) * 55) * ramp((0.045 - z) * 57) * ramp((0.027 - h) * 110);
    // Bring the open rim of the nape under the existing articulated throat.
    // The submental fold stays clear of the collar even in profile.
    const tuck = ramp((-h - 0.029) * 19) * ramp((0.029 - z) * 22);
    x *= 1 - 0.105 * tuck;
    z += 0.024 * tuck;
    const hinge = lipEdge ? (aperture ? 1 : 0) : ramp((0.001 - mouthHeight) / 0.006);
    // Transfer jaw motion to the chin and the lower lip without dragging
    // the bridge of the nose or moving a close-fitting helmet.
    let y = HEIGHT + h;
    x *= 1 + taper * ((jaw - 1) * 0.52 + (chin - 1) * 0.38 * chinWeight);
    x *= 1 + lips * ((width - 1) * 0.95 - 0.23 * purse + 0.044 * press);
    x += shape.spacing * band(x - 0.037, 0.034) * band(h, 0.039) * mask;
    z += noseWeight * nose + cheek * ((elf ? 0.003 : 0.0005) + 0.006 * shape.cheeks);
    y += ridge * brow + (0.0015 + 0.006 * shape.cheeks) * cheek;
    y -= drop * hinge * Math.max(lower * lips, ramp((-h - 0.059) * 29) * mask);
    const line = feminine ? -0.0719 + 0.0013 * age : -0.07325 - 0.001 * age;
    const rest = ramp((0.032 - x) * 61) * mask * band(h - line, 0.012);
    const bow = 0.00094 * band(x - 0.009, 0.008) - 0.00052 * band(x - 0.018, 0.009);
    y += rest * (line - h) * 0.56 + lips * bow;
    y += lips * (bite * Math.min(1, x * 39) ** 2 - mouthHeight * (0.09 + 0.35 * press));
    z += lips * (purse * 0.003 - (feminine ? 0.0028 : 0.002));
    // Keep the bridge, the centre seam and the helmet fit symmetric.
    // Skin and landmark attachments share the same crooked half-smile.
    const corner = band(x - 0.028, 0.022) * band(mouthHeight, 0.015);
    const arch = band(x - 0.047, 0.032) * band(h - 0.023, 0.012);
    y += corner * mask * bite * 0.81;
    if (mask && (corner || arch)) offsets.push(id, mask * (shape.arch * arch + shape.smile * corner));
    if (elf || demon) {
      const point = ear * ramp((h + 0.023) * 28);
      x += point * (elf ? 0.055 : 0.048);
      y += point * (elf ? 0.052 : 0.026);
      z -= point * (elf ? 0.046 : 0.024);
      y += socket * (x - 0.033) * (elf ? 0.095 : 0.12);
    }
    const lid = order[id];
    if (lid === 0 || socket > 0) {
      // The upper lid travels further and closes faster than the lower one.
      y -= (feminine ? 0.0009 : 0.00055) * socket * ramp(h * 500);
      const travel = blink + 0.32 * Math.sign(h) * blink * (1 - blink);
      const amount = travel * (lid === 0 ? 1 : socket);
      y += (HEIGHT - y) * amount;
      z += 0.001 * amount;
    }
    // Warmth varies continuously across the same skin, including dyed
    // complexions. Keep lip pigment subtle and leave depth to the geometry.
    const crease = lipEdge ? 0.19 : lip ? 0.075 : 0;
    const fold = band(x + 0.49 * mouthHeight - 0.034, 0.009) * band(h + 0.063, 0.025) * mask;
    const orbit = band(h + 0.011, 0.01) * band(x - 0.035, 0.026) * mask;
    const dark =
      1 -
      0.14 * socket -
      0.03 * lower -
      0.08 * ridge -
      crease -
      (lid === 0 ? 0.12 : 0) -
      (0.035 + age * 0.16) * (fold + orbit);
    const blush =
      lip || lipEdge ? (feminine ? 0.125 : 0.097) : 0.082 * cheek + 0.067 * noseWeight + 0.047 * ear;
    const warmth = shape.undertone * 0.053 * mask;
    const stubble = feminine || demon || elf || lip || lipEdge ? 0 : lower * mask * (1 - chinWeight * 0.57);
    const colour = complexion(
      skin,
      dark + blush + warmth - 0.056 * stubble,
      dark - 0.79 * blush - 0.022 * stubble,
      dark - 0.35 * blush - warmth,
    );
    points[id] = [x, y, z, 0, 0, 0, colour];
  }
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i],
      ib = indices[i + 1],
      ic = indices[i + 2];
    const p = points[ia],
      q = points[ib],
      t = points[ic];
    const u = q[0] - p[0],
      v = q[1] - p[1],
      w = q[2] - p[2];
    const x = t[0] - p[0],
      y = t[1] - p[1],
      z = t[2] - p[2];
    const nx = v * z - w * y,
      ny = w * x - u * z,
      nz = u * y - v * x;
    // Area weighted normals share the midsagittal tangent.
    for (const k of [p, q, t]) {
      if (k[0]) k[3] += nx;
      k[4] += ny;
      k[5] += nz;
    }
    materials[i / 3] =
      Math.min(order[ia], order[ib], order[ic]) < 4 ? (p[1] + q[1] + t[1] > HEIGHT * 3 ? 43 : 44) : 17;
  }
  // Only a few vertices differ. Share normals and untouched vertices
  // between halves instead of reconstructing a second head per frame.
  const opposite = points.slice();
  for (let i = 0; i < offsets.length; i += 2) {
    const id = offsets[i];
    opposite[id] = points[id].slice();
    opposite[id][1] += offsets[i + 1];
  }
  return { points, opposite, indices, materials };
}

export function fittedHead(m, shape, skin, elf, demon, feminine, drop) {
  const fierce = m.warMode || m.action === 'attack' || m.action === 'hit';
  const expr = {
    age: shape.age,
    brow: shape.brow + (fierce ? -0.0034 : m.talking ? 0.0017 : 0) + (m.flinch ?? 0) * 0.001,
    bite: (fierce ? -0.0021 : 0.0017) - (m.flinch ?? 0) * 0.003,
    blink: m.blink ? 1 : Math.max(fierce ? 0.19 : 0, ramp(m.eyelid ?? 0)),
    press: m.press ?? 0,
    purse: m.round ?? 0,
    drop,
  };
  const key = [m.avatarLod, shape.pigment, skin, elf, demon, feminine, ...Object.values(expr)].join('/');
  let model = cache.get(key);
  if (model) cache.delete(key);
  else {
    model = surface(m.avatarLod, shape, skin, elf, demon, feminine, expr);
    if (cache.size >= 14) cache.delete(cache.keys().next().value);
  }
  cache.set(key, model);
  return model;
}
