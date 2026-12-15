import { copyFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '../../artifacts/gm-land');
const defaults = { threshold: 4, pixel: 24 };
const maxPixels = 16_777_216;
const escapeHtml = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function imageOptions(args) {
  const options = { ...defaults, strict: false, save: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--render') continue;
    if (arg === '--strict') {
      options.strict = true;
      continue;
    }
    if (arg === '--save-baseline') {
      options.save = true;
      continue;
    }
    const match = /^--(threshold|pixel)(?:=(.*))?$/.exec(arg);
    if (!match) throw Error('Unknown image option ' + arg);
    const [, key, inline] = match;
    const value = inline ?? args[++i];
    const n = Number(value);
    if (
      !value?.trim() ||
      !Number.isFinite(n) ||
      n < 0 ||
      (key === 'threshold' ? n > 100 : n > 255 || !Number.isInteger(n))
    )
      throw Error('Invalid --' + key + ' value');
    options[key] = n;
  }
  return options;
}

async function list(directory) {
  const rows = await readdir(directory, { withFileTypes: true }).catch((e) => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  return rows
    .filter((e) => e.isFile() && /\.png$/i.test(e.name) && !/(^|-)failed\.png$/i.test(e.name))
    .map((e) => e.name)
    .sort();
}

export async function saveBaseline(directory = root) {
  const names = await list(directory);
  if (!names.length) throw Error('No screenshots to save.');
  const folder = path.join(directory, 'baseline');
  await mkdir(folder, { recursive: true });
  for (const name of names) await copyFile(path.join(directory, name), path.join(folder, name));
  return names.length;
}

async function readFrame(file) {
  const { data, info } = await sharp(file, { limitInputPixels: maxPixels })
    .flatten({ background: '#000' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// Work in display-space RGB. Ignore small colour changes from antialiasing,
// weather and compressor rounding, count each changed pixel only once.
// A size change is always significant, even with an otherwise blank border.
export function compareFrames(a, b, { pixel, threshold } = defaults) {
  const width = Math.max(a.width, b.width),
    height = Math.max(a.height, b.height);
  if (width * height > maxPixels) throw Error('Heatmap would exceed 16 megapixels.');
  const rgb = Buffer.alloc(width * height * 3);
  const resized = a.width !== b.width || a.height !== b.height;
  let changed = 0,
    total = 0,
    peak = 0,
    delta = 0;
  let x1 = width,
    y1 = height,
    x2 = 0,
    y2 = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const src = x < a.width && y < a.height,
        dst = x < b.width && y < b.height;
      if (!src && !dst) continue;
      total++;
      const i = 3 * (y * a.width + x),
        j = 3 * (y * b.width + x),
        k = 3 * (y * width + x);
      const d =
        !src || !dst
          ? 255
          : Math.max(
              Math.abs(a.data[i] - b.data[j]),
              Math.abs(a.data[i + 1] - b.data[j + 1]),
              Math.abs(a.data[i + 2] - b.data[j + 2]),
            );
      peak = Math.max(peak, d);
      delta += d;
      if (!src || !dst || d > pixel) {
        changed++;
        x1 = Math.min(x, x1);
        y1 = Math.min(y, y1);
        x2 = Math.max(x, x2);
        y2 = Math.max(y, y2);
        rgb[k] = 255;
        rgb[k + 1] = Math.min(225, Math.round(d * 0.9));
        rgb[k + 2] = 72;
      } else {
        const l = (b.data[j] * 3 + b.data[j + 1] * 6 + b.data[j + 2]) * 0.027;
        rgb[k] = l;
        rgb[k + 1] = l + 9;
        rgb[k + 2] = l + 17;
      }
    }
  const percent = (100 * changed) / total;
  const status = resized ? 'resized' : percent > threshold ? 'review' : changed ? 'tolerated' : 'same';
  return {
    rgb,
    stats: {
      status,
      width,
      height,
      total,
      changed,
      percent,
      peak,
      meanDelta: delta / total,
      baseline: [a.width, a.height],
      current: [b.width, b.height],
      bounds: changed ? [x1, y1, x2, y2] : null,
    },
  };
}

const labels = {
  same: 'Zgodny',
  tolerated: 'W tolerancji',
  review: 'Do oceny',
  resized: 'Zmiana rozmiaru',
  missing: 'Brak bieżącego obrazu',
  new: 'Brak wzorca',
  error: 'Błąd odczytu',
  skipped: 'Spoza tej sesji',
};
const alertStatus = (status) => ['review', 'resized', 'error', 'missing', 'new'].includes(status);

function htmlReport(report) {
  const cards = [...report.frames].sort(
    (a, b) =>
      Number(alertStatus(b.status)) - Number(alertStatus(a.status)) || (b.percent ?? 0) - (a.percent ?? 0),
  );
  const link = (url, caption) =>
    `<figure><a href="${url}"><img loading="lazy" alt="${caption}" src="${url}"></a><figcaption>${caption}</figcaption></figure>`;
  return `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>GM Land · Porównanie obrazów</title>
<style>
*{box-sizing:border-box}body{max-width:1800px;margin:auto;padding:2vw 3vw;background:#091319;color:#f2ecdc;font:16px/1.45 system-ui,sans-serif}
h1,h2{font-family:Georgia,serif;color:#f1d59e;margin-bottom:.3em}h2{font-size:1.28rem}
article{border-top:1px solid #6c614e;padding-bottom:1.5rem}header{margin-bottom:1.5rem}p{margin:.5rem 0;color:#aed1d2}
span{margin-right:1rem;color:#79e0b5;font-weight:bold}.warn{color:#ffac76}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:1rem}figure{margin:.7rem 0 0}
img{display:block;width:100%;height:auto;max-height:62vh;object-fit:contain;object-position:top left}figcaption{font-size:.875rem;padding:.4rem 0;color:#b8c5c6}
</style><header><h1>GM Land · Porównanie obrazów</h1>
<p>${report.compared} porównanych · ${report.alerts} do oceny · ${report.skipped} spoza sesji</p>
<p>Próg zmian wynosi ${report.threshold}% powierzchni. Piksel liczy się po zmianie co najmniej jednego kanału o więcej niż ${report.pixel} z 255.</p>
<p>Na mapie różnic czerwony oznacza zmianę, a żółty większą różnicę. Kliknij obraz, aby otworzyć go w pełnej rozdzielczości.</p></header>
${cards
  .map((f) => {
    const file = encodeURIComponent(f.name);
    const stats =
      f.changed == null
        ? ''
        : `${f.percent.toFixed(3)}% · ${f.changed} z ${f.total} pikseli · ${f.baseline.join(' × ')} → ${f.current.join(' × ')}`;
    const photos =
      f.status === 'skipped'
        ? ''
        : (f.status !== 'new' ? link('../baseline/' + file, 'Przed') : '') +
          (f.status !== 'missing' ? link('../' + file, 'Po') : '') +
          (f.heatmap ? link(encodeURIComponent(f.heatmap), 'Mapa różnic') : '');
    return `<article><h2>${escapeHtml(f.name)}</h2><span class="${alertStatus(f.status) ? 'warn' : ''}">${labels[f.status]}</span>${stats}
      ${f.error ? escapeHtml(f.error) : ''}<section>${photos}</section></article>`;
  })
  .join('')}</html>`;
}

export async function compareImages(directory = root, options = defaults, fresh = null) {
  const baseline = path.join(directory, 'baseline'),
    out = path.join(directory, 'compare');
  const current = new Set(await list(directory)),
    before = new Set(await list(baseline));
  if (!before.size)
    throw Error('Missing baseline. Run node tools/audit/gm-land-images.mjs --save-baseline first.');
  await mkdir(out, { recursive: true });
  const frames = [];
  const names = [...new Set([...current, ...before])].sort();
  for (const name of names) {
    if (fresh && !fresh.has(name) && current.has(name)) {
      frames.push({ name, status: 'skipped' });
      continue;
    }
    if (!current.has(name)) {
      frames.push({ name, status: 'missing' });
      continue;
    }
    if (!before.has(name)) {
      frames.push({ name, status: 'new' });
      continue;
    }
    try {
      // Decode a single pair at a time even on machines with many cores.
      const a = await readFrame(path.join(baseline, name));
      const b = await readFrame(path.join(directory, name));
      const { stats, rgb } = compareFrames(a, b, options);
      const heatmap = name;
      await sharp(rgb, { raw: { width: stats.width, height: stats.height, channels: 3 } })
        .png({ compressionLevel: 3 })
        .toFile(path.join(out, heatmap));
      frames.push({ name, ...stats, heatmap });
    } catch (e) {
      frames.push({ name, status: 'error', error: e.message });
    }
  }
  const { threshold, pixel } = options;
  const report = {
    threshold,
    pixel,
    compared: frames.filter((f) => f.total).length,
    alerts: frames.filter((f) => alertStatus(f.status)).length,
    skipped: frames.filter((f) => f.status === 'skipped').length,
    frames,
  };
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  await writeFile(path.join(out, 'index.html'), htmlReport(report));
  return report;
}

async function run(options, fresh) {
  const report = await compareImages(root, options, fresh);
  console.log(
    `GM Land · ${report.compared} compared · ${report.alerts} to review · ${report.skipped} outside this run`,
  );
  for (const f of report.frames)
    if (alertStatus(f.status))
      console.log(f.name, f.status, f.percent == null ? '' : f.percent.toFixed(3) + '%');
  console.log(path.join(root, 'compare', 'index.html'));
  if (
    !report.compared ||
    report.frames.some((f) => f.status === 'error') ||
    (options.strict && report.alerts)
  )
    process.exitCode = 1;
}

export async function compareRender(render, options) {
  if (options.save) throw Error('Use the separate gm-land-images.mjs CLI to overwrite baselines.');
  const snapshot = new Map();
  for (const name of await list(root)) snapshot.set(name, (await stat(path.join(root, name))).mtimeMs);
  // A first run on a new checkout teaches the baseline once. Afterwards
  // a render never overwrites it, even if a comparison was unsuccessful.
  const seeded = (await list(path.join(root, 'baseline'))).length > 0;
  if (!seeded && snapshot.size) await saveBaseline();
  await render();
  if (!seeded && !snapshot.size) {
    console.log('Initial baseline created from', await saveBaseline(), 'frames');
    return;
  }
  const fresh = new Set();
  for (const name of await list(root)) {
    if (snapshot.get(name) !== (await stat(path.join(root, name))).mtimeMs) fresh.add(name);
  }
  await run(options, fresh);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = imageOptions(process.argv.slice(2));
  if (options.save) console.log('Stored baseline for', await saveBaseline(), 'frames');
  else await run(options);
}
