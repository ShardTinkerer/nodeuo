import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const root = resolve(repository, '.profiles/gfxv2-ai-probe');
const assets = resolve(repository, 'apps/client/public/assets');
const tool = resolve(repository, 'tools/.cache/realesrgan/realesrgan-ncnn-vulkan.exe');
const input = resolve(root, 'input');
await mkdir(input, { recursive: true });
const samples = [];
for (const kind of ['land', 'static', 'gump', 'texmap']) {
  const manifest = JSON.parse(await readFile(resolve(assets, `gfxv2/meta/${kind}.json`), 'utf8'));
  const preferred = kind === 'gump' ? [12, 13, 14, 15] : kind === 'static' ? [20034, 20035] : [];
  const entries = [...new Set([...preferred.map(String), ...Object.keys(manifest.tiles).filter((id) => {
    const t = manifest.tiles[id]; return t.w >= 24 && t.h >= 24 && t.w <= 300 && t.h <= 300;
  }).filter((_, i) => i % 170 === 0).slice(0, 6)])];
  for (const id of entries) {
    const tile = manifest.tiles[id]; if (!tile) continue;
    const file = `${kind}-${Number(id).toString(16)}.png`;
    await copyFile(resolve(assets, tile.originalFile), resolve(input, file));
    samples.push({ file, kind, id: Number(id), w: tile.w, h: tile.h });
  }
}
const mobileIndex = JSON.parse(await readFile(resolve(assets, 'gfxv2/meta/mobiles-index.json'), 'utf8'));
const shard = JSON.parse(await readFile(resolve(assets, mobileIndex.shards[6].file), 'utf8'));
for (const body of [400, 401]) {
  const frames = shard.bodies[body]?.actions?.[4]?.dirs?.[0] ?? [];
  for (const [index, frame] of frames.entries()) {
    if (!frame || index > 3) continue;
    const file = `mobile-${body}-${index}.png`;
    await copyFile(resolve(assets, frame.originalFile), resolve(input, file));
    samples.push({ file, kind: 'mobile', id: `${body}:${index}`, w: frame.w, h: frame.h });
  }
}
async function run(model, source, output, scale) {
  await mkdir(output, { recursive: true });
  const started = performance.now();
  await new Promise((done, reject) => {
    const child = spawn(tool, ['-i', source, '-o', output, '-s', '4', '-n', model,
      '-m', resolve(dirname(tool), 'models'), '-g', '0', '-j', '2:2:2', '-t', '256', '-f', 'png'], { windowsHide: true });
    let errors = '';
    child.stderr.on('data', (data) => { errors = (errors + data.toString()).slice(-4000); });
    child.on('error', reject);
    child.on('exit', (code) => code === 0 ? done() : reject(new Error(`AI probe ${code}: ${errors}`)));
  });
  const seconds = (performance.now() - started) / 1000;
  console.log(`${model} ${scale}x: ${samples.length} sprites in ${seconds.toFixed(3)}s`);
  return { model, scale, seconds, output: basename(output) };
}
const results = [];
for (const model of ['realesr-animevideov3', 'realesrgan-x4plus', 'realesrgan-x4plus-anime']) {
  results.push(await run(model, input, resolve(root, model), 4));
}
results.push(await run('realesr-animevideov3', resolve(root, 'realesr-animevideov3'), resolve(root, 'cascade-16x'), 16));
results.push(await run('realesrgan-x4plus', resolve(root, 'realesrgan-x4plus'), resolve(root, 'cascade-16x-general'), 16));
await writeFile(resolve(root, 'report.json'), JSON.stringify({ samples, results }, null, 2));
