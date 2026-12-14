import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_HALF_H, TILE_HALF_W, Z_STEP } from '../../apps/client/src/shared/iso.js';
import sharp from './safe-sharp.js';

const root = resolve(import.meta.dirname, '../..');
const defaultOutput = resolve(root, 'apps/client/public/custom/nodeuo-originals/.sources/architecture');
const defaultAssets = resolve(root, 'apps/client/public/assets');
const materials = ['sandstone', 'plaster', 'clay', 'slate', 'rubble', 'oak', 'brick', 'timber', 'blue'];
const scale = 4;
const staticOffset = 0x4000;
const wall = (along, surface, detail = 'plain') => ({ along, surface, detail });
const roof = (along, pitch, ridge = false, surface = pitch ? 'clay' : 'slate') => ({ along, pitch, ridge, surface });

// Directions follow same-height fixture runs and entrances in map placement metadata.
const modules = new Map([
  [0x0159, wall('x', 'sandstone')], [0x015a, wall('y', 'sandstone')],
  [0x015e, wall('corner', 'sandstone')], [0x015f, wall('y', 'sandstone')], [0x0160, wall('x', 'sandstone')],
  [0x0161, wall('post', 'sandstone')],
  [0x0162, wall('y', 'sandstone', 'window')], [0x0163, wall('x', 'sandstone', 'window')],
  [0x0165, wall('x', 'sandstone')], [0x0166, wall('y', 'sandstone')],
  [0x0169, wall('y', 'sandstone', 'coping')], [0x016a, wall('x', 'sandstone', 'coping')],
  [0x0175, wall('corner', 'sandstone', 'fortress')], [0x0176, wall('y', 'sandstone', 'fortress')],
  [0x0177, wall('x', 'sandstone', 'fortress')], [0x017e, wall('x', 'sandstone', 'fortress')],
  [0x017f, wall('y', 'sandstone', 'fortress')], [0x0180, wall('x', 'sandstone', 'fortress')],
  [0x0181, wall('y', 'sandstone', 'fortress')], [0x0184, wall('x', 'sandstone', 'coping')],
  [0x0185, wall('y', 'sandstone', 'coping')],
  [0x0197, wall('x', 'sandstone', 'coping')], [0x0198, wall('y', 'sandstone', 'coping')],
  [0x0199, wall('x', 'sandstone', 'coping')], [0x019a, wall('y', 'sandstone', 'coping')],
  [0x01b1, wall('x', 'sandstone', 'coping')], [0x01b2, wall('y', 'sandstone', 'coping')],
  [0x01ff, wall('corner', 'plaster', 'framed')], [0x0201, wall('corner', 'plaster', 'framed')],
  [0x0202, wall('post', 'sandstone')],
  [0x0203, wall('x', 'plaster', 'framed')], [0x0204, wall('y', 'plaster', 'framed')],
  [0x0205, wall('x', 'plaster', 'framed')], [0x0206, wall('y', 'plaster', 'framed')],
  [0x0207, wall('x', 'plaster', 'window')], [0x0208, wall('y', 'plaster', 'window')],
  [0x020b, wall('x', 'plaster', 'framed')], [0x020c, wall('y', 'plaster', 'framed')],
  [0x05b4, roof('x', -3)], [0x05b5, roof('x', 3)], [0x05bf, roof('y', 3, true)],
  [0x05c0, roof('y', -3)], [0x05c1, roof('y', 3)],
  [0x05c2, roof('x', 3, true, 'oak')], [0x05c3, roof('x', -3, false, 'oak')], [0x05c4, roof('x', 3, false, 'oak')],
]);

for (const id of [0x055c, 0x055d, 0x055e, 0x055f, 0x0560, 0x0561,
  0x0570, 0x0571, 0x0572, 0x0573, 0x0574, 0x0575, 0x0576, 0x0577, 0x0578]) {
  modules.set(id, roof('y', 0));
}

const json = async path => JSON.parse(await readFile(path, 'utf8'));
const alphaByte = 255;
const channelByte = value => Math.max(0, Math.min(255, Math.round(value)));
const lerp = (start, end, ratio) => start + (end - start) * ratio;

export async function loadArchitectureSurfaces(path, names = materials, rows = 3, columns = 3) {
  const png = await readFile(path);
  const { width, height } = await sharp(png).metadata();
  if (width < 192 || height < 192) throw new Error('The architecture material atlas is too small');
  const result = new Map();
  for (let i = 0; i < names.length; i++) {
    const row = Math.floor(i / columns), col = i % columns;
    const left = Math.round(col * width / columns) + 7, top = Math.round(row * height / rows) + 7;
    const cellWidth = Math.round((col + 1) * width / columns) - left - 7;
    const cellHeight = Math.round((row + 1) * height / rows) - top - 7;
    const { data, info } = await sharp(png).extract({ left, top, width: cellWidth, height: cellHeight })
      .resize(192, 192, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    // Soften opposing edges in the source material before it is repeated across modules.
    for (let edge = 0; edge < 14; edge++) {
      const weight = 0.5 * (1 - edge / 14) ** 2;
      for (let track = 0; track < 192; track++) for (let channel = 0; channel < 3; channel++) {
        for (const [first, last] of [
          [(track * 192 + edge) * 3 + channel, (track * 192 + 191 - edge) * 3 + channel],
          [(edge * 192 + track) * 3 + channel, ((191 - edge) * 192 + track) * 3 + channel],
        ]) {
          const a = data[first], b = data[last];
          data[first] = channelByte(lerp(a, b, weight));
          data[last] = channelByte(lerp(b, a, weight));
        }
      }
    }
    result.set(names[i], { data, side: info.width });
  }
  return result;
}

function painter(w, h, surfaces) {
  const width = w * scale, height = h * scale;
  const data = Buffer.alloc(width * height * 4);
  const project = (x, y, lift) => [(w / 2 + (x - y) * TILE_HALF_W) * scale,
    (h - TILE_HALF_H + (x + y) * TILE_HALF_H - lift) * scale];

  function face(a, b, c, surface, light, detail) {
    const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
    const determinant = bx * cy - cx * by;
    if (Math.abs(determinant) < 0.01) return;
    const fourth = [b[0] + cx, b[1] + cy];
    const startX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0], fourth[0])));
    const startY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1], fourth[1])));
    const limitX = Math.min(width, Math.ceil(Math.max(a[0], b[0], c[0], fourth[0])));
    const limitY = Math.min(height, Math.ceil(Math.max(a[1], b[1], c[1], fourth[1])));
    for (let y = startY; y < limitY; y++) for (let x = startX; x < limitX; x++) {
      const rx = x + 0.5 - a[0], ry = y + 0.5 - a[1];
      const u = (cy * rx - cx * ry) / determinant, v = (bx * ry - by * rx) / determinant;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const finish = detail?.(u, v);
      if (finish === false) continue;
      const { data: field, side } = surfaces.get(finish?.surface ?? surface);
      const sx = Math.round(u * (side - 1)), sy = Math.round(v * (side - 1));
      const base = (sy * side + sx) * 3;
      const pix = (y * width + x) * 4;
      const grade = light * (finish?.light ?? 1);
      data[pix] = channelByte(field[base] * grade + 3);
      data[pix + 1] = channelByte(field[base + 1] * grade + 1);
      data[pix + 2] = channelByte(field[base + 2] * grade);
      data[pix + 3] = alphaByte;
    }
  }

  return { project, face, png: () => sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer() };
}

function roundedWindow(u, v, radius) {
  const distance = Math.abs(u - 0.5);
  if (distance > radius || v > 0.68 || v < 0.24) return false;
  return v >= 0.36 || (distance / radius) ** 2 + ((v - 0.36) / 0.12) ** 2 <= 1;
}

function finishWall(detail) {
  return (u, v) => {
    if (detail === 'window' && roundedWindow(u, v, 0.34)) {
      if (roundedWindow(u, v, 0.23) && v < 0.65) return false;
      if (v > 0.64) return { surface: 'oak', light: 1.12 };
      if (u < 0.24 || u > 0.76) return { surface: 'blue', light: 1.15 };
      return { surface: 'oak', light: 0.87 };
    }
    if (detail === 'framed' && (u < 0.075 || u > 0.925 || v < 0.12 || v > 0.89))
      return { surface: 'oak', light: v < 0.035 ? 1.26 : 0.87 };
    if (v < 0.045) return { light: 1.15 };
    if ((detail === 'fortress' || detail === 'coping') && v < 0.12) return { light: 0.76 };
    if (v > 0.88) return { light: lerp(0.95, 0.69, (v - 0.88) / 0.12) };
    return undefined;
  };
}

function wallStrip({ project, face }, along, surface, detail, elevation, depth) {
  const p = (distance, cross, z) => along === 'x' ? project(distance, cross, z) : project(cross, distance, z);
  const light = along === 'x' ? 0.88 : 1.02;
  const edge = 0.5, back = edge - depth;
  face(p(0.5, back, elevation), p(0.5, edge, elevation), p(0.5, back, 0), surface, light * 0.69);
  face(p(-0.5, edge, elevation), p(0.5, edge, elevation), p(-0.5, edge, 0), surface, light, finishWall(detail));
  face(p(-0.5, back, elevation), p(0.5, back, elevation), p(-0.5, edge, elevation), surface, 1.16);
}

function column({ project, face }, surface, rise, canvasHeight = Infinity) {
  function stone(lower, upper, depth, light) {
    const visibleDepth = Math.min(depth, (canvasHeight - upper - 0.25) / (2 * TILE_HALF_H));
    const edge = 0.5, back = edge - visibleDepth;
    face(project(back, edge, upper), project(edge, edge, upper), project(back, edge, lower), surface, light * 0.86);
    face(project(edge, back, upper), project(edge, edge, upper), project(edge, back, lower), surface, light);
    face(project(back, back, upper), project(edge, back, upper), project(back, edge, upper), surface, light * 1.16);
  }
  stone(0, 8, 0.40, 0.77);
  stone(8, rise - 6, 0.28, 1.02);
  stone(rise - 6, rise, 0.42, 1.13);
}

function woodenShingles(u, v) {
  const row = Math.floor(v * 4), rise = v * 4 - row;
  const course = u * 5 + (row % 2) * 0.5;
  const column = Math.floor(course), edge = course - column;
  const shade = edge < 0.045 || rise > 0.91 ? 0.58 : rise > 0.84 ? 1.16 : 0.86;
  return { light: shade + ((column * 3 + row) % 5) * 0.035 };
}

function roofPanel({ project, face }, { along, pitch, ridge, surface }) {
  // Lift pitched modules together so the lowest corner fits their bottom-anchored canvas.
  const eaveLift = Math.abs(pitch) * Z_STEP / 2;
  const p = (low, pitchAxis, offset = 0) => {
    const lift = eaveLift + Z_STEP * (ridge ? -Math.abs(pitchAxis) * pitch : pitchAxis * pitch) + offset;
    return along === 'y' ? project(low, pitchAxis, lift) : project(pitchAxis, low, lift);
  };
  const finish = surface === 'oak' ? woodenShingles : undefined;
  const panel = (first, last, light) => face(p(-0.5, first), p(0.5, first), p(-0.5, last), surface, light, finish);
  if (ridge) {
    panel(-0.5, 0, 1.02);
    panel(0, 0.5, 0.85);
    face(p(-0.5, -0.05, 1), p(0.5, -0.05, 1), p(-0.5, 0.05, 1), surface, 1.17);
  } else {
    panel(-0.5, 0.5, pitch < 0 ? 0.85 : 1.02);
  }
}

function render(w, h, tileHeight, design, surfaces) {
  const art = painter(w, h, surfaces);
  if (design.pitch !== undefined) {
    roofPanel(art, design);
  } else {
    const { along, surface, detail, fitCanvas } = design;
    const rise = tileHeight * Z_STEP;
    if (along === 'post') column(art, surface, rise, fitCanvas ? h : Infinity);
    else {
      const nominalDepth = detail === 'fortress' ? 0.30 : 0.16;
      // In compact legacy canvases shorten the top face before reducing a wall's height.
      const depth = fitCanvas ? Math.min(nominalDepth, Math.max(0.02, (h - TILE_HALF_H - rise - 0.25) / TILE_HALF_H)) : nominalDepth;
      const visibleRise = fitCanvas ? Math.min(rise, h - TILE_HALF_H * (1 + depth) - 0.25) : rise;
      if (along !== 'x') wallStrip(art, 'y', surface, detail, visibleRise, depth);
      if (along !== 'y') wallStrip(art, 'x', surface, detail, visibleRise, depth);
    }
  }
  return art.png();
}

export function renderRegisteredArchitecture(id, { w, h, height }, surfaces) {
  const design = modules.get(id);
  if (!design) throw new Error(`Unknown architecture module ${id}`);
  return render(w, h, height, design, surfaces);
}

async function preview(output, pieces) {
  const columns = 8;
  const cellWidth = Math.max(110, ...pieces.map(piece => piece.w * 2 + 10));
  const cellHeight = Math.max(252, ...pieces.map(piece => piece.h * 2 + 10));
  const rows = Math.ceil(pieces.length / columns);
  const layers = [];
  for (const [i, piece] of pieces.entries()) {
    const width = piece.w * 2, height = piece.h * 2;
    layers.push({ input: await sharp(piece.png).resize(width, height).toBuffer(),
      left: i % columns * cellWidth + Math.floor((cellWidth - width) / 2),
      top: Math.floor(i / columns) * cellHeight + cellHeight - height - 5 });
  }
  await sharp({ create: { width: columns * cellWidth, height: rows * cellHeight, channels: 4,
    background: '#233133' } }).composite(layers).png().toFile(resolve(output, 'module-preview.png'));
}

export async function buildArchitecture({ atlas, output = defaultOutput, assets = defaultAssets,
  definitions = modules, vegetalRoofAtlas } = {}) {
  const [surfaces, catalog, tiledata, vegetalSurfaces] = await Promise.all([
    loadArchitectureSurfaces(atlas ?? resolve(output, 'surfaces.png')),
    json(resolve(assets, 'nodeuo-originals-support/index.json')),
    json(resolve(assets, 'tiledata.json')),
    vegetalRoofAtlas && loadArchitectureSurfaces(vegetalRoofAtlas, ['thatch', 'palm'], 2),
  ]);
  for (const [name, surface] of vegetalSurfaces || []) surfaces.set(name, surface);
  const metadata = await json(resolve(assets, catalog.metadata.static));
  await mkdir(output, { recursive: true });
  const pieces = new Map();
  for (const [id, design] of definitions) {
    const target = id + staticOffset;
    const info = metadata.tiles[target], entry = tiledata.statics[id];
    if (!info || !entry) throw new Error(`Architecture target 0x${id.toString(16)} is missing`);
    const { w, h } = info;
    const png = await render(w, h, entry.height, design, surfaces);
    const hash = createHash('sha256').update(png).digest('hex');
    if (!pieces.has(hash)) {
      const image = `module-${id.toString(16).padStart(4, '0')}.png`;
      await writeFile(resolve(output, image), png);
      pieces.set(hash, { label: entry.name, image, png, w, h, targets: [] });
    }
    pieces.get(hash).targets.push({ kind: 'static', id: target });
  }
  const rendered = [...pieces.values()];
  const tiles = rendered.map(({ label, image, targets }) => ({ label, image, targets }));
  await writeFile(resolve(output, 'architecture-recipe.json'), JSON.stringify({ tiles }, null, 2) + '\n');
  await preview(output, rendered);
  return { art: rendered.length, targets: definitions.size, output };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await buildArchitecture({ atlas: process.argv[2], output: process.argv[3] }), null, 2));
}
