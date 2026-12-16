// Two staged WebGL views of expansion architecture. No shard login or export needed.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../../../artifacts/diorama/world/', import.meta.url));
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.DIORAMA_BROWSER || 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  await page.route('**/*', async (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://preview.local') return route.abort();
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<style>*{margin:0}canvas{width:100%;height:100vh;display:block}</style><canvas></canvas>',
      });
    if (!/^\/src\/[\w/-]+\.(?:js|json)$/.test(pathname)) return route.abort();
    return route.fulfill({
      contentType: pathname.endsWith('.json') ? 'application/json' : 'application/javascript',
      path: fileURLToPath(new URL('..' + pathname, import.meta.url)),
    });
  });
  await page.goto('http://preview.local/');
  await page.evaluate(async () => {
    const { mountMesh } = await import('/src/renderer/diorama-gl.js');
    const { createGeometry } = await import('/src/renderer/diorama-geometry.js');
    const { drawLife } = await import('/src/renderer/diorama-life.js');
    const { drawBuildings } = await import('/src/renderer/diorama-buildings.js');
    const { drawTerrain, contactField, terrainField } = await import('/src/renderer/diorama-ground.js');
    const gl = mountMesh(document.querySelector('canvas'));
    window.renderDistrict = (scene) => {
      const room = scene === 'vault';
      const model = {
        ox: 317,
        oz: 610,
        height: 0,
        half: 16,
        people: [],
        houses: [],
        ground: [],
        objects: [],
      };
      const add = (id, name, x, z, y = 0, height = 0, flags = 0, color) =>
        model.objects.push({ id, name, x, z, y, height, flags, color });
      for (let x = -16; x <= 17; x++)
        for (let z = -16; z <= 17; z++)
          model.ground.push({ x, y: 0, z, id: 3, name: room ? 'stone' : 'grass', known: true });
      for (let i = 0; i < 55; i++)
        add(
          0xcda,
          ['oak tree', 'cedar tree', 'cypress tree'][i % 3],
          ((i * 17) % 29) - 14,
          -6 - (i % 10),
          0,
          23,
        );
      for (let i = 0; i < 33; i++) add(0xcda, 'bush', ((i * 13) % 23) - 11, -4 - (i % 9));
      for (let x = -6; x <= 6; x++)
        for (let z = -5; z <= 6; z++) {
          if (!room && Math.abs(x) > 2) continue;
          if (!room && x === 0) add(0x4396, 'canal 07 f1 east', x, z, -0.229, 10);
          else if (room) add(0x47ee, 'medusafloor', x, z);
          else
            add(
              Math.abs(x) === 2 ? 0x4dec : 0x432b,
              Math.abs(x) === 2 ? 'floortrim east' : 'floor a4 east',
              x,
              z,
            );
        }
      const lamps = [];
      if (room) {
        for (let x = -10; x <= 10; x++)
          for (const y of [0, 20 / 7]) add(0xc9, 'stone wall', x, -3, y, 20, 0x50);
        for (let x = -5; x <= 5; x++) add(0x99c8, 'marble bar exterior', x, -1.726);
        for (const s of [-1, 1]) {
          add(0x4b64, 'cityflag brittain so', 2.92 * s, -2, 1.56, 0, 0, s === 1 ? 0x334976 : 0x812d41);
          add(0x4040, 'gargoyle sculpture (', 2.41 * s, -1.45, 1.028);
          add(0x9964, 'wall fern south', 1.334 * s, -3, 2.638);
          add(0x4b74, 'exodus nexus south', 3.611 * s, -0.39);
          add(0x19ab, 'fire', 1.85 * s, -1.465, 1.04);
          lamps.push({ x: s * 1.83, y: 1.75, z: -0.981, magic: false });
        }
        add(0xa2c8, 'wall_sea_chart_map_s', 0, -3, 2.27);
        add(0x9ab, 'metal chest', 0, -1.496, 1.027);
        for (const s of [-1, 1]) {
          add(0x9c6d, 'hordemedium south', s * 1.04, -1.496, 1.027);
          add(0x9c72, 'hordesmall south', s * 1.512, -1.424, 1.027);
          add(0xe41, 'metal chest', 2.441 * s, 0.287);
        }
        add(0x9c69, 'hordelarge south', 0, 0.83);
        for (let i = 0; i < 13; i++)
          add(
            0x9c72,
            'hordesmall south',
            Math.sin(i * 2.39) * (0.55 + i * 0.079),
            0.66 + Math.cos(i * 2.39) * 0.614,
          );
        for (let i = 0; i < 19; i++)
          add(
            0x1b4f + (i % 4),
            'treasure',
            Math.sin(i * 2.401) * (1.12 + i * 0.061),
            0.313 + Math.cos(i * 2.401) * 1.309,
          );
        for (let i = 0; i < 21; i++)
          add(
            0xeef,
            'gold coins',
            Math.sin(i * 2.401) * (1.15 + i * 0.065),
            1.051 + Math.cos(i * 2.401) * 1.249,
          );
      } else {
        for (const s of [-1, 1]) {
          add(0x4b74, 'exodus nexus south', 1.125 * s, -2);
          add(0x4b75, 'exodus nexus south', 1.115 * s, -0.893);
          add(0x4b64, 'cityflag brittain so', 2.43 * s, -2, 0, 0, 0, s === 1 ? 0x324765 : 0x752946);
          add(0x4040, 'gargoyle sculpture (', 2.232 * s, 0.88);
          add(0x2476, 'cherry tree', 4 * s, -1, 0, 23);
          add(0x2477, 'cherry tree', 5.51 * s, 2.902, 0, 23);
          for (let i = -4; i <= 4; i++) add(0xcda, 'bush', (3.05 + 0.087 * Math.sin(i)) * s, i);
          add(0xb20, 'lamp post', 1.91 * s, 2.88);
          lamps.push(
            { x: s * 1.91, y: 1.89, z: 2.88, magic: false },
            { x: s * 1.13, y: 2.38, z: -1.55, magic: true },
          );
        }
        add(0xf6c, 'blue moongate', 0, -2.61, 0.29);
      }
      const g = createGeometry(210000);
      drawTerrain(g, model);
      const handled = drawBuildings(g, model);
      const extra = [];
      drawLife(g, model, handled, [], extra);
      const mesh = g.finish();
      if (mesh.limited || !mesh.data.every(Number.isFinite) || extra.length)
        throw Error('Invalid scenery or unmapped decorations ' + extra.map((o) => o.name));
      gl.setScene(model, { ...mesh, lamps, field: terrainField(model), contact: contactField(model) });
      gl.render({
        first: true,
        eye: room ? { x: -0.64, y: 2.113, z: 3.921 } : { x: -0.44, y: 1.96, z: 5.827 },
        yaw: room ? 0.114 : 0.067,
        pitch: room ? -0.144 : -0.096,
        zoom: 1,
        night: room ? 0.256 : 0.16,
        time: 1311,
        dead: false,
        climate: { haze: 0.31, sunset: room ? 0.591 : 0.51 },
      });
      return mesh.count;
    };
  });
  for (const key of ['canal', 'vault']) {
    const count = await page.evaluate((key) => window.renderDistrict(key), key);
    await page.screenshot({ path: output + key + '.png' });
    console.log(key, count);
  }
} finally {
  await browser.close();
}
