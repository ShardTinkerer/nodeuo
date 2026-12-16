// Run from the repository root with extracted TileData. --gallery creates
// synthetic, offline WebGL studies of the models used in the live client.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { drawLife } from '../../apps/client/src/renderer/diorama-life.js';
import { localExhibit } from '../../apps/client/src/renderer/diorama-exhibits.js';
import { dropLayout } from '../../apps/client/src/renderer/diorama-drops.js';
import { drawBuildings, buildingHints } from '../../apps/client/src/renderer/diorama-buildings.js';
import { drawPaths } from '../../apps/client/src/renderer/diorama-ground.js';
import { drawRelief, prepareReliefs } from '../../apps/client/src/renderer/diorama-relief.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
const assets = JSON.parse(readFileSync('apps/client/public/assets/tiledata.json', 'utf8')).statics;
const catalogue = JSON.parse(readFileSync('apps/scripts/src/data/config/items.json', 'utf8'));
const ids = [...new Set(catalogue.map((o) => o.artId))];
const output = 'artifacts/diorama';
mkdirSync(output, { recursive: true });
const g = createGeometry(5000);
const survey = [];
for (const x of [0, 20]) {
  const report = {
    distance: x,
    definitions: catalogue.length,
    ids: ids.length,
    models: 0,
    reliefs: [],
    missing: [],
    noSerial: [],
    invalid: [],
  };
  for (const id of ids) {
    const row = assets[id],
      o = {
        ...row,
        name: row?.name?.trim().toLowerCase() ?? '',
        id,
        x,
        y: 0,
        z: 0,
        ...buildingHints(id, {}),
        exhibit: localExhibit(id, row),
        serial: 0x40000001,
        amount: 10,
      };
    const m = {
      ox: 0,
      oz: 0,
      height: 0,
      half: 25,
      houses: [],
      objects: [o],
      ground: [{ x, z: 0, y: 0, known: true }],
    };
    const leaves = [],
      unlisted = [];
    g.reset();
    const handled = drawBuildings(g, m, leaves);
    const layout = dropLayout(m, handled);
    drawPaths(g, m, handled, layout.onPath);
    drawLife(g, m, handled, leaves, unlisted, null, layout.place().displays);
    const name = '0x' + id.toString(16) + ' ' + o.name;
    const fallback = prepareReliefs(unlisted, {});
    if (fallback.length) {
      report.reliefs.push(name);
      for (const part of fallback) drawRelief(g, part);
    } else if (g.count || leaves.length) report.models++;
    if (!g.count && !leaves.length) report.missing.push(name);
    const mesh = g.finish();
    if (g.count && !mesh.serials?.includes(o.serial) && !leaves.length && !fallback.length)
      report.noSerial.push(name);
    if (g.full || !mesh.data.every(Number.isFinite)) report.invalid.push(name);
  }
  survey.push(report);
  const summary = Object.entries(report).map(([field, v]) => field + '=' + (Array.isArray(v) ? v.length : v));
  console.log('[diorama-items]', summary.join(' '));
}
writeFileSync(path.join(output, 'item-coverage.json'), JSON.stringify(survey, null, 2) + '\n');
if (survey.some((row) => row.missing.length || row.invalid.length || row.noSerial.length))
  process.exitCode = 1;
if (process.argv.includes('--gallery')) {
  const { chromium } = await import('../../apps/client/node_modules/playwright/index.mjs');
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 910 } });
    page.on('pageerror', console.error);
    await page.route('**/*', async (r) => {
      const u = new URL(r.request().url()),
        p = u.pathname;
      if (u.origin !== 'http://preview.local') return r.abort();
      if (p === '/')
        return r.fulfill({
          contentType: 'text/html',
          body: '<style>*{margin:0}canvas{width:100%;height:100vh;display:block}</style><canvas></canvas>',
        });
      if (/^\/src\/[\w/-]+\.(?:js|json)$/.test(p))
        return r.fulfill({
          contentType: p.endsWith('json') ? 'application/json' : 'application/javascript',
          path: path.resolve('apps/client' + p),
        });
      return r.abort();
    });
    await page.goto('http://preview.local/');

    const groups = {
      collection: [
        [0x1810, 0x4c3e, 0x2124, 0x9bc7],
        [0x225e, 0x185d, 0x428c, 0x2afd],
      ],
      feast: [
        [0x98d, 0x1ad4, 0x2d4f, 0x995],
        [0x1041, 0x98c, 0x283e, 0x1040],
      ],
      aquarium: [
        [0x3b0d, 0x3b0e, 0x3afc, 0x3b10],
        [0x3b00, 0x3b03, 0x3b04, 0x3b15],
      ],
      miniatures: [
        [0x20dd, 0x2764, 0x457c, 0x2cfd],
        [0x20e1, 0x25c4, 0x12ca, 0x428c],
      ],
      gardens: [
        [0x4c41, 0x4514, 0x4c45, 0x4c53],
        [0x491b, 0x9967, 0x4960, 0x30e2],
      ],
      fixtures: [
        [0x4c49, 0x407c, 0x4c4d, 0x497d],
        [0x9a9b, 0x20ee, 0x9d09, 0x9db1],
      ],
      reagents: [
        [0xf7a, 0xf7b, 0xf84, 0xf85],
        [0xf86, 0xf88, 0xf8c, 0xf8d],
      ],
      market: [
        [0xe75, 0xe76, 0xefa, 0xff1],
        [0xf0b, 0xeed, 0xf30, 0xf0c],
      ],
      jewels: [
        [0xf0a, 0xf0b, 0xf0c, 0xf0d],
        [0xf26, 0xeed, 0xf11, 0xf18],
      ],
      crafts: [
        [0x1f14, 0xf78, 0x1bd1, 0x1bdd],
        [0xf7d, 0xf8a, 0xf81, 0x4077],
      ],
    };
    const names = process.argv.slice(2).filter((n) => n !== '--gallery');
    for (const [name, rows] of Object.entries(groups)) {
      if (names.length && !names.includes(name)) continue;
      const elevated = name === 'gardens' || name === 'fixtures';
      const objects = rows.flatMap((row, j) =>
        row.map((id, i) => ({
          ...assets[id],
          exhibit: localExhibit(id, assets[id]),
          id,
          name: assets[id]?.name?.toLowerCase() ?? '',
          x: (i - 1.5) * (elevated ? 1.36 : 0.647),
          y: 0,
          z: (j - 0.5) * (elevated ? 1.6 : 0.667),
          amount: name === 'market' && id === 0xeed ? 1 : 80,
          serial: i + j * 10 + 1,
        })),
      );
      const count = await page.evaluate(
        async ({ objects, elevated }) => {
          const { mountMesh } = await import('/src/renderer/diorama-gl.js');
          const { createGeometry } = await import('/src/renderer/diorama-geometry.js');
          const { drawLife } = await import('/src/renderer/diorama-life.js');
          const { drawTerrain, contactField, terrainField } = await import('/src/renderer/diorama-ground.js');
          const c = document.querySelector('canvas'),
            gl = (window.gl ??= mountMesh(c));
          const mock = {
            half: elevated ? 29 : 16,
            ox: 1349,
            oz: 1717,
            height: 0,
            people: [],
            houses: [],
            ground: [],
            objects,
          };
          for (let x = -mock.half; x <= mock.half + 1; x++)
            for (let z = -mock.half; z <= mock.half + 1; z++)
              mock.ground.push({ x, y: 0, z, id: 3, name: 'stone', known: true });
          const g = createGeometry(90000);
          drawTerrain(g, mock);
          if (!elevated) g.box(0, -0.5, 0, 3.019, 0.5, 1.9, 0x613a27, 1, 3);
          if (!elevated)
            for (const s of [-1, 1]) {
              g.box(s * 1.52, -0.21, 0, 0.063, 0.24, 2.02, 0xc79962, 1, 16);
              g.box(0, -0.21, s * 0.981, 3.064, 0.24, 0.061, 0xc79962, 1, 16);
            }
          const before = g.count;
          drawLife(g, mock);
          if (g.full || !g.finish().data.every(Number.isFinite)) throw Error('Invalid item study mesh.');
          gl.setScene(mock, {
            ...g.finish(),
            lamps: [{ x: 1.55, y: 1.32, z: 0.6, magic: false }],
            field: terrainField(mock),
            contact: contactField(mock, new Map(objects.map((o) => [o.serial, o]))),
          });
          gl.setActors(createGeometry(100).finish(), []);
          gl.render({
            first: true,
            eye: elevated ? { x: 0, y: 3.56, z: 3.22 } : { x: 0, y: 1.515, z: 0.96 },
            yaw: 0,
            pitch: elevated ? -0.707 : -0.995,
            zoom: 1,
            night: 0.05,
            time: 1311,
            dead: false,
            climate: { haze: 0.2, sunset: 0.28 },
          });
          return g.count - before;
        },
        { objects, elevated },
      );
      await page.screenshot({ path: 'artifacts/diorama/drops-' + name + '.png' });
      console.log(name, count);
    }
  } finally {
    await browser.close();
  }
}
