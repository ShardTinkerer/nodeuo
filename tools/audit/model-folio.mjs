// Standalone field guide. Build once from the two local packs. No asset
// server, game data installation or external URL is needed to view it.
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { indexModels, resolveVariant } from '../../apps/client/src/renderer/diorama-overrides.js';

const client = createRequire(new URL('../../apps/client/package.json', import.meta.url));
const { build } = await import(pathToFileURL(client.resolve('vite')));
const dir = 'apps/client/public/client-rigs/',
  out = 'artifacts/NodeUO-Bestiary/';
const read = async (f) => JSON.parse(await readFile(dir + f, 'utf8'));
const stock = await read('stock.json'),
  native = await read('anatomy/index.json');
const modelIndex = indexModels({ entries: [], schema: 3 }, stock, native);
const rows = [];
await mkdir(out + 'models', { recursive: true });
await copyFile(dir + 'CREDITS.md', out + 'CREDITS.md');
await copyFile('LICENSE', out + 'LICENSE');
const seen = new Set();
async function include(record) {
  const key = record.asset;
  if (seen.has(key)) return;
  seen.add(key);
  const bytes = record.nativeSkin
    ? await readFile(dir + 'anatomy/' + key + '.rig')
    : gzipSync(await readFile(dir + key + '.json'));
  await writeFile(
    out + 'models/' + key + '.js',
    'window.folioModel("' + key + '","' + bytes.toString('base64') + '");',
  );
}
for (const { key, category, aliases, asset } of native.entries) {
  const [body, kind, trait, mark, variant, corvid] = JSON.parse(key);
  const humanoid = kind === 'person';
  const a = {
    body,
    humanoid,
    species: humanoid ? undefined : kind,
    visualKey: aliases[0],
    trait,
    mark,
    variant,
    corvid,
  };
  const ref = modelIndex.body.get(a.body);
  const active = resolveVariant(ref, a),
    base = resolveVariant(ref, { ...a, previewSource: 'native' });
  if (!active || base?.asset !== asset) throw Error('Cannot resolve ' + key);
  await include(active);
  await include(base);
  const name = (aliases[0] ?? kind).replaceAll('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  rows.push({ name, kind, aliases, category, active, base: active.asset === base.asset ? null : base });
}
rows.sort((a, b) => a.name.localeCompare(b.name, 'en'));
if (stock.entries.some((entry) => !seen.has(entry.asset))) throw Error('Unreachable starter model');
const result = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  build: {
    write: false,
    target: 'es2022',
    lib: { entry: path.resolve('tools/audit/model-folio-view.js'), formats: ['iife'], name: 'ModelFolio' },
  },
});
const js = (Array.isArray(result) ? result[0] : result).output.find((e) => e.type === 'chunk').code;
const html = await readFile('tools/audit/model-folio.html', 'utf8');
await writeFile(
  out + 'index.html',
  html
    .replace('/*DATA*/', () => JSON.stringify(rows).replaceAll('<', '\\u003c'))
    .replace('/*APP*/', () => js.replaceAll('</script', '<\\/script')),
);
console.log(out, rows.length, 'profiles', seen.size, 'models');
