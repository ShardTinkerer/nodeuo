// Offline conversion of the CC0 KayKit meshes listed below. No fetches at runtime.
// node tools/bake-diorama-props.mjs [flat directory containing the .obj and .png files]
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const commit = 'b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07';
const dungeon = `https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/${commit}/addons/kaykit_dungeon_remastered/Assets`;
const restaurant =
  'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0/153c8a7535b48237854cb54ff6890679f8c574d1/addons/kaykit_restaurant_bits/Assets';
const output = new URL('../apps/client/src/renderer/props/kaykit.json', import.meta.url);
const models =
  'chest chest_lid barrel_large barrel_small keg bottle_A_labeled_green bottle_B_brown bottle_C_green box_large coin coin_stack_small key keyring plate plate_food_B chair stool candle_lit'.split(
    ' ',
  );
const kitchen =
  'bowl food_ingredient_carrot food_ingredient_cheese food_ingredient_ham food_ingredient_lettuce food_ingredient_onion food_ingredient_potato food_ingredient_steak pan_A pot_A pot_A_stew stew_bowl jar_A_small jar_C_medium'.split(
    ' ',
  );
async function asset(source, folder, name) {
  if (process.argv[2]) return readFile(join(process.argv[2], name));
  const result = await fetch(`${source}/${folder}/${name}`);
  if (!result.ok) throw new Error(`${name}: ${result.status}`);
  return Buffer.from(await result.arrayBuffer());
}

// Colour ramp centroids replace texture fetches on tiny faces. The high byte
// identifies wood, metal, glass and flame so the client can apply shard hues.
function material(name, colour) {
  const r = colour >> 16,
    g = (colour >> 8) & 255,
    b = colour & 255;
  if (name.startsWith('bottle')) return g > r || (name === 'bottle_B_brown' && g < r * 0.61) ? 31 : 0;
  if (name === 'candle_lit') return r > 235 && g < 236 && b < 155 ? 1 : 0;
  if (name.startsWith('plate')) return 0;
  if (name.startsWith('coin') || name.startsWith('key') || b >= r) return 16;
  return 3;
}
function bake(name, obj, { data, info: { width, height } }, food) {
  const vertices = [],
    tex = [],
    faces = [],
    palette = new Map();
  for (const line of obj.split(/\r?\n/)) {
    const [tag, ...values] = line.trim().split(/\s+/);
    if (tag === 'v') vertices.push(values.map(Number));
    if (tag === 'vt') tex.push(values.map(Number));
    if (tag !== 'f') continue;
    const points = values.map((entry) => entry.split('/').map((i) => Number(i) - 1));
    const coord = (axis, scale) =>
      (points.reduce((sum, p) => sum + tex[p[1]][axis], 0) * scale) / points.length;
    const x = Math.min(width - 1, Math.floor(coord(0, width)));
    const y = Math.min(height - 1, Math.floor(height - coord(1, height)));
    const colour = data.readUIntBE(3 * (y * width + x), 3);
    const surface = food
      ? /^(pan|pot)_/.test(name) && Math.abs((colour >> 16) - (colour & 255)) < 26
        ? 16
        : 0
      : material(name, colour);
    const id = colour + surface * 0x1000000;
    if (!palette.has(id)) palette.set(id, palette.size);
    for (let i = 2; i < points.length; i++)
      faces.push(points[0][0], points[i - 1][0], points[i][0], palette.get(id));
  }
  // [vertex count, palette length], signed Q12 vertices, palette, indexed
  // triangles. Meshes with up to 256 points need one byte per index.
  const bytes = vertices.length <= 256 ? 1 : 2;
  if (!faces.length || palette.size > 256 || vertices.length > 65535) throw new Error(name);
  const buffer = Buffer.alloc(4 + vertices.length * 6 + palette.size * 4 + faces.length * bytes);
  let p = buffer.writeUInt16LE(vertices.length);
  p = buffer.writeUInt16LE(palette.size, p);
  for (const v of vertices) for (const a of v) p = buffer.writeInt16LE(Math.round(a * 4096), p);
  for (const entry of palette.keys()) p = buffer.writeUInt32LE(entry, p);
  for (const index of faces) p = buffer.writeUIntLE(index, p, bytes);
  if (p !== buffer.length) throw new Error(name);
  return buffer.toString('base64');
}
const packed = {};
for (const [source, folder, sheet, keys] of [
  [dungeon, 'texture', 'dungeon_texture.png', models],
  [restaurant, 'textures', 'restaurantbits_texture.png', kitchen],
]) {
  const ramp = await sharp(await asset(source, folder, sheet))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const name of keys)
    packed[name] = bake(
      name,
      (await asset(source, 'obj', name + '.obj')).toString(),
      ramp,
      source === restaurant,
    );
}
await writeFile(output, JSON.stringify(packed, null, 2) + '\n');
console.log(Object.keys(packed).length, 'CC0 models,', JSON.stringify(packed).length, 'bytes');
