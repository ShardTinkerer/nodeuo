import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const client = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(process.env.ASSET_QUALITY_ROOT || resolve(client, 'public/assets'));
const output = resolve(process.env.ASSET_QUALITY_OUTPUT || resolve(client, '../../artifacts/asset-quality-2026-10-02.json'));
const json = async (file) => JSON.parse(await readFile(resolve(root, file), 'utf8'));
const size = async (file) => { try { return (await stat(resolve(root, file))).size; } catch { return 0; } };
const kinds = {};
for (const kind of ['land', 'static', 'gump', 'texmap', 'mobiles']) {
  const manifest = await json(`${kind}-atlas${kind === 'mobiles' ? '-index' : ''}.json`);
  const width = manifest.atlasW || 2048, height = manifest.atlasH || 2048;
  const files = [];
  if (kind === 'mobiles') {
    for (const row of Object.values(manifest.pages)) files.push({ png: row.file, ktx2: row.ktx2?.file });
  } else {
    const padding = { land: 2, static: 3, gump: 3, texmap: 2 }[kind];
    for (const page of new Set(Object.values(manifest.tiles).map((tile) => tile.page))) {
      const stem = `${kind}-atlas-${String(page).padStart(padding, '0')}`;
      files.push({ png: `${stem}.png`, ktx2: `${stem}.ktx2` });
    }
  }
  const sizes = await Promise.all(files.map(async ({ png, ktx2 }) => ({ png: await size(png), ktx2: ktx2 ? await size(ktx2) : 0 })));
  const unique = new Map();
  let references = 0, bodies = 0, emptyFrameSlots = 0;
  if (kind === 'mobiles') {
    for (const row of Object.values(manifest.shards)) {
      const shard = await json(row.file);
      bodies += Object.keys(shard.bodies).length;
      for (const body of Object.values(shard.bodies)) for (const action of Object.values(body.actions)) {
        for (const frames of Object.values(action.dirs)) for (const f of frames) {
          if (!f) { emptyFrameSlots++; continue; }
          references++; unique.set(`${f.page}:${f.u}:${f.v}:${f.w}:${f.h}`, f);
        }
      }
    }
  } else {
    for (const tile of Object.values(manifest.tiles)) {
      references++;
      unique.set(`${tile.page}:${tile.u}:${tile.v}`, { ...tile, w: tile.w || manifest.tileW, h: tile.h || manifest.tileH });
    }
  }
  const widths = [...unique.values()].map((f) => f.w).sort((a, b) => a - b);
  const heights = [...unique.values()].map((f) => f.h).sort((a, b) => a - b);
  const percentile = (values, p) => values[Math.min(values.length - 1, Math.floor(values.length * p))] || 0;
  const decodedBytes = files.length * width * height * 4;
  kinds[kind] = { manifestPageCount: manifest.pageCount, usedPages: files.length, width, height,
    pngFiles: sizes.filter((f) => f.png).length, ktx2Files: sizes.filter((f) => f.ktx2).length,
    pngBytes: sizes.reduce((sum, f) => sum + f.png, 0), ktx2Bytes: sizes.reduce((sum, f) => sum + f.ktx2, 0),
    references, uniqueFrames: unique.size, ...(kind === 'mobiles' ? { bodies, emptyFrameSlots, shards: Object.keys(manifest.shards).length, shardSize: manifest.shardSize } : {}),
    frameWidth: { median: percentile(widths, .5), p95: percentile(widths, .95), max: widths.at(-1) },
    frameHeight: { median: percentile(heights, .5), p95: percentile(heights, .95), max: heights.at(-1) },
    packedPixelFraction: [...unique.values()].reduce((sum, f) => sum + f.w * f.h, 0) / (files.length * width * height),
    rgbaBytesAllPages: decodedBytes,
    upscale: [1, 2, 4].map((factor) => ({ factor, width: width * factor, height: height * factor,
      rgbaBytesPerPage: width * height * 4 * factor ** 2, rgbaBytesAllPages: decodedBytes * factor ** 2 })),
  };
}
const gumps = await json('gump-atlas.json');
const report = { generatedAt: new Date().toISOString(), root, kinds,
  paperdollBodies: [12, 13, 14, 15].map((id) => ({ id, ...gumps.tiles[id] })),
  totals: { usedPages: Object.values(kinds).reduce((sum, row) => sum + row.usedPages, 0),
    pngBytes: Object.values(kinds).reduce((sum, row) => sum + row.pngBytes, 0),
    ktx2Bytes: Object.values(kinds).reduce((sum, row) => sum + row.ktx2Bytes, 0),
    rgbaBytesAllPages: Object.values(kinds).reduce((sum, row) => sum + row.rgbaBytesAllPages, 0) },
  notes: ['Canonical manifest pages only; excludes legacy animation copies and stale files.',
    'RGBA numbers are no-mipmap estimates for the full library, not simultaneous live residency.',
    'Packed fraction sums unique frame rectangles; it does not measure opaque pixels or compression quality.'],
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
