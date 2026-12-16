// Local, offline comparison of real-shard screenshots. Reference files are
// private build artifacts. A run never overwrites an accepted baseline.
import path from 'node:path';
import { readFile, writeFile, mkdir, cp, readdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '../..');
const output = path.join(root, 'artifacts/evo');
const src = path.join(root, 'artifacts/diorama');
const suites = process.argv.includes('--classic-only') ? ['classic'] : ['classic', 'originals'];
const report = [],
  failures = [];
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );
const inside = (...parts) => path.join(output, ...parts);
const local = (file) => path.relative(output, file).replaceAll('\\', '/');
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
await mkdir(output, { recursive: true });
async function samples(file) {
  const pixels = await sharp(file)
    .removeAlpha()
    .resize(240, 150, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer();
  const avg = pixels.reduce((a, b) => a + b, 0) / pixels.length;
  const sigma = Math.sqrt(pixels.reduce((a, b) => a + (b - avg) ** 2, 0) / pixels.length);
  return { pixels, avg, sigma };
}
function delta(a, b) {
  let sum = 0,
    large = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    if (d > 35) large++;
  }
  return { mad: sum / a.length, changed: large / a.length };
}

for (const variant of suites) {
  const originals = variant === 'originals';
  const base = inside(originals ? 'before-originals' : 'before');
  const current = path.join(src, originals ? 'trammel-originals' : 'trammel');
  const perf = path.join(src, 'evolution', variant, 'report.json');
  if (process.argv.includes('--capture')) {
    for (const mode of ['--trammel', '--evolution'])
      execFileSync(
        process.execPath,
        ['tools/audit/diorama-browser.mjs', mode, ...(originals ? ['--originals'] : [])],
        { cwd: root, stdio: 'inherit' },
      );
  }
  if (process.argv.includes('--baseline')) {
    if (await exists(base)) throw Error('Existing baseline retained at ' + base);
    await cp(current, base, { recursive: true });
    if (await exists(perf)) await cp(perf, path.join(base, 'performance.json'));
  }
  const hasBase = await exists(base);
  if (!hasBase && process.argv.includes('--require-reference'))
    failures.push(variant + ' has no reference set');
  const cases = await json(path.join(current, 'report.json'));
  const files = (await readdir(current)).filter((f) => /^[\w-]+\.png$/.test(f)).sort();
  if (hasBase)
    for (const f of await readdir(base))
      if (f.endsWith('.png') && !files.includes(f)) failures.push(variant + ' missing ' + f);
  if (cases.length < 10 || files.length < 30) failures.push(variant + ' incomplete scene set');
  for (const entry of cases) {
    if (
      entry.graphics !== variant ||
      entry.missing ||
      entry.staticGaps ||
      (originals && entry.originalLayers < 1) ||
      /Budget reached/.test(entry.status)
    )
      failures.push(variant + ' ' + entry.name + ' incomplete world data or budget overrun');
  }
  const metrics = (await exists(perf)) ? (await json(perf)).graphics : null;
  if (metrics && (!metrics.benchmark?.p95 || !metrics.frames || !metrics.triangles))
    failures.push(variant + ' empty render statistics');
  const referencePerf = path.join(base, 'performance.json');
  if (metrics && (await exists(referencePerf))) {
    const before = (await json(referencePerf)).graphics;
    if (metrics.benchmark.p95 > before.benchmark.p95 * 1.65 + 5)
      failures.push(variant + ' p95 above reference tolerance');
  }
  const shots = [];
  for (const file of files) {
    const now = path.join(current, file),
      prev = path.join(base, file);
    const { pixels, avg, sigma } = await samples(now);
    const comparison = (await exists(prev)) ? delta((await samples(prev)).pixels, pixels) : null;
    const alert = avg < 4 || avg > 248 || sigma < 3 || comparison?.mad > 47 || comparison?.changed > 0.6;
    if (alert) failures.push(variant + ' ' + file + ' outside visual tolerance');
    shots.push({
      file,
      avg,
      sigma,
      alert,
      comparison,
      current: local(now),
      reference: comparison ? local(prev) : null,
    });
  }
  report.push({ variant, cases: cases.length, shots, metrics });
}
const highlights = [
  ['Ember Yard · Sanctuary', 'living/classic/sanctuary'],
  ['Ember Yard · Fire', 'living/originals/fire'],
  ['2D · Field kit', '../enhanced-2d/originals/field-kit'],
  ['2D · Wardrobe', '../enhanced-2d/classic/outfits'],
  ['3D · Magery pose replay', 'actors/classic/magery-hands-replay'],
  ['3D · Custom vortex replay', 'actors/originals/custom-vortex-replay'],
  ['3D · The bridge in rain', 'mounted-patrol'],
  ['3D · Sunset', 'trammel/britain-docks-sky'],
  ['Director · Keyframes', 'evolution/classic/director'],
  ['Field benchmark', 'evolution/originals/benchmark'],
  ['3D Studio · Pose', 'admin-rig-atelier'],
  ['3D Studio · Dye protection', 'admin-rig-mask'],
];
const cards = [];
for (const [title, slug] of highlights) {
  const file = path.join(src, slug + '.png');
  if (!(await exists(file))) continue;
  cards.push(
    `<figure><a href="${local(file)}"><img loading="lazy" src="${local(file)}" alt="${title}"></a><figcaption>${title}</figcaption></figure>`,
  );
}
const movies = [];
for (const variant of suites) {
  const file = path.join(src, 'evolution', variant, 'replay.webm');
  if (await exists(file)) movies.push(`<a href="${local(file)}">${variant} · WebM</a>`);
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NodeUO · Field comparisons</title>
<style>body{margin:3vw;background:#091215;color:#e1e4dc;font:15px system-ui}h1,h2{color:#f4d5a4;font-family:Georgia}strong{color:#85d6c1}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(520px,96%),1fr));gap:20px}figure{margin:0}figure>div{position:relative}img{width:100%;display:block}figure img+img{position:absolute;inset:0;clip-path:inset(0 50% 0 0)}input{accent-color:#e5b474;width:100%}a{color:#81d1cb}figcaption{padding:9px 0}.alert{color:#ff9978}nav{display:flex;gap:14px;flex-wrap:wrap}</style>
<h1>NodeUO · Field comparisons</h1>
<p>Drag each slider to compare the reference on the left with the new render on the right. Open the image title for full resolution. Changes include moving water, sky, lights and creatures.</p>
<nav>${report.map((r) => `<a href="#${r.variant}">${r.variant} · ${r.shots.length} views</a>`).join('')} <a href="audit.json">Raw measurements</a> ${movies.join(' ')}</nav>
<h2>Field notes</h2><section>${cards.join('')}</section>
${report
  .map(
    ({
      variant,
      shots,
      metrics,
      cases,
    }) => `<h2 id="${variant}">${variant.toUpperCase()} &nbsp; / &nbsp; ${cases} sites</h2>
<p>${metrics ? `${metrics.width} × ${metrics.height} · p95 ${metrics.benchmark.p95.toFixed(1)} ms · ${(metrics.uploadBytes / 1048576).toFixed(1)} MiB uploaded · ${metrics.draws} draws in ${metrics.frames} frames` : 'No frame sample for this set'}</p><section>
${shots
  .map(
    (
      s,
    ) => `<figure><div><img loading="lazy" src="${s.current}" alt="Current">${s.reference ? `<img loading="lazy" src="${s.reference}" alt="Reference">` : ''}</div>${s.reference ? `<input type="range" aria-label="Reference visibility" value="50" oninput="this.previousSibling.lastChild.style.clipPath='inset(0 '+(100-this.value)+'% 0 0)'">` : ''}
<figcaption class="${s.alert ? 'alert' : ''}"><a href="${s.current}">${s.file}</a> · ${s.comparison ? `mean change ${s.comparison.mad.toFixed(1)} / 255 · ${(s.comparison.changed * 100).toFixed(1)}% over threshold` : 'Current only'} ${s.alert ? ' · CHECK' : ''}</figcaption></figure>`,
  )
  .join('')}</section>`,
  )
  .join('')}</html>`;
await writeFile(inside('index.html'), html);
await writeFile(inside('audit.json'), JSON.stringify({ report, failures }, null, 2));
console.log(
  report.map((r) => [r.variant, r.cases, r.shots.length, r.shots.filter((s) => s.reference).length]),
);
if (failures.length) {
  console.error(failures);
  process.exitCode = 1;
}
