// Render controlled paperdoll close-ups without logging in or loading a shard.
// Run with --before to record the baseline, without it to render the next pass.
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { createServer } from '../../apps/client/node_modules/vite/dist/node/index.js';

const repo = path.resolve(import.meta.dirname, '../..');
const out = path.join(repo, 'artifacts/diorama');
const tag = process.argv.includes('--before') ? 'before' : 'after';
const hairStudy = process.argv.includes('--hair');
const styles = process.argv.includes('--styles');
const file = path.join(
  out,
  (styles ? 'hair-styles-' : hairStudy ? 'hair-details-' : 'head-study-') + tag + '.png',
);
await mkdir(out, { recursive: true });
const vite = await createServer({
  root: path.join(repo, 'apps/client'),
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  logLevel: 'error',
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1728, height: 1280 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/\[Portrait\]|WebGL: INVALID/.test(m.text())) errors.push(m.text());
  });
  await page.route('**/study.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"></body>' }),
  );
  await page.goto('http://127.0.0.1:' + vite.httpServer.address().port + '/study.html');
  const counts = await page.evaluate(
    async ({ hairStudy, styles }) => {
      const { portraitMesh } = await import('/src/ui/gumps/paperdoll-portrait.js');
      const { renderPortrait } = await import('/src/renderer/portrait-gl.js');
      const studies = styles
        ? [
            ['Short', 400, 7, 0xc98e69, 0x203b, 0x4c3021],
            ['Long', 401, 14, 0xddaa83, 0x203c, 0x924f2a],
            ['Ponytail', 401, 12, 0xd0966b, 0x203d, 0x623411],
            ['Mohawk', 400, 7, 0x95584c, 0x2044, 0x4a2321],
            ['Pageboy', 401, 7, 0xc98e69, 0x2045, 0x7d4321],
            ['Buns', 401, 7, 0xc98e69, 0x2046, 0x482f23],
            ['Afro', 400, 9, 0x925847, 0x2047, 0x251a19],
            ['Receding', 400, 2, 0x996453, 0x2048, 0x533428],
            ['Pigtails', 401, 14, 0xddaa83, 0x2049, 0x75392b],
            ['Topknot', 400, 2, 0x996453, 0x204a, 0x533428],
            ['Medium', 605, 7, 0xbc8666, 0x2fbf, 0x665145],
            ['Feather', 606, 13, 0xdaaa87, 0x2fc0, 0xbc9956],
            ['Mullet', 605, 18, 0xcc9960, 0x2fc2, 0xa06033],
            ['Flower', 606, 14, 0xcc9960, 0x2fcc, 0x794b34],
            ['Knot', 606, 12, 0x9e6654, 0x2fce, 0x482f21],
            ['Braid', 606, 7, 0xc98e69, 0x2fcf, 0x623416],
            ['Bun', 606, 14, 0xd6996a, 0x2fd0, 0xc99045],
            ['Spiked', 605, 7, 0xc98e69, 0x2fd1, 0x6a4531],
          ]
        : hairStudy
          ? [
              ['Short', 400, 7, 0xc98e69, 0x203b, 0x382519, 0x203f],
              ['Vandyke', 400, 10, 0xcc9673, 0x203d, 0x502e20, 0x204d],
              ['Goatee', 400, 17, 0xa9644d, 0x2048, 0x483732, 0x2040],
              ['Moustache', 400, 7, 0xc98e69, 0x204a, 0x683824, 0x2041],
              ['Trimmed', 400, 7, 0xc98e69, 0x203c, 0x754420, 0x204b],
              ['Full', 400, 7, 0xc98e69, 0x203c, 0x683718, 0x204c, 0, 0x988577],
              ['Long', 400, 7, 0xc98e69, 0x203c, 0x302119, 0x203e, 0x140a],
              ['Visor', 400, 7, 0xc98e69, 0x203c, 0x965428, 0x204c, 0x1412],
            ]
          : [
              ['Human', 400, 7, 0xc98e69, 0x203b, 0x462d20],
              ['Human', 401, 14, 0xddaa83, 0x203c, 0x7d4321],
              ['Beard', 400, 33, 0xb77b5e, 0x2045, 0x86441c, 0x203e],
              ['Elf', 606, 13, 0xdaaa87, 0x2049, 0xcb9751],
              ['Gargoyle', 666, 9, 0x9a5344],
              ['Elf', 605, 32, 0x987360, 0x203d, 0x362a23],
              ['Helmet', 400, 7, 0xc98e69, 0x203b, 0x462d20, 0, 0x140a],
              ['Leather cap', 401, 14, 0xddaa83, 0x203c, 0x7d4321, 0, 0x1db9],
            ];
      const sheet = document.body.appendChild(document.createElement('canvas'));
      sheet.width = innerWidth;
      sheet.height = innerHeight;
      const ctx = sheet.getContext('2d');
      const w = sheet.width / 6,
        h = sheet.height / (styles ? 3 : 4);
      ctx.fillStyle = '#091315';
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.font = '15px Segoe UI';
      return studies.map(([label, body, serial, color, hair, tone, beard, hat, dye], index) => {
        const gear = {};
        if (hair) gear[11] = { id: hair, color: tone };
        if (beard) gear[16] = { id: beard, color: dye ?? tone };
        if (hat) gear[6] = { id: hat, name: '' };
        const mesh = portraitMesh({
          x: 0,
          y: 0,
          z: 0,
          dir: 4,
          body,
          serial,
          color,
          gear,
          self: true,
          humanoid: true,
          portrait: true,
          detailTier: 3,
          refine: true,
        });
        if (!mesh.eyes || !mesh.data.every(Number.isFinite)) throw Error('Invalid head: ' + body);
        // Neutralise the resting head turn for the front view. No idle motion.
        for (const [j, angle] of (styles ? [-0.52] : [0, -0.65, 1.53]).entries()) {
          const x = styles ? (index % 6) * w : ((index % 2) * 3 + j) * w,
            y = Math.floor(index / (styles ? 6 : 2)) * h;
          // The game tracks the eyes. Sample a wider plate so the back of
          // the skull is also visible at 90 degrees, then centre the head.
          const image = renderPortrait(mesh, angle - 0.195, w * 4, h * 2, {
            time: 0,
            illustrated: true,
            zoom: styles ? 3.18 : body === 666 || hairStudy ? 3.56 : 4.4,
            focus: styles ? 0.876 : hairStudy ? 0.898 : 0.916,
          });
          if (!image) throw Error('WebGL 2 portrait unavailable');
          const wash = ctx.createLinearGradient(x, y, x + w, y + h);
          wash.addColorStop(0, '#314648');
          wash.addColorStop(1, '#101e22');
          ctx.fillStyle = wash;
          ctx.fillRect(x, y, w - 2, h - 2);
          const shift = styles ? 0.21 : [0, 0.27, -0.5][j] * (body === 666 || hairStudy ? 0.8 : 1);
          ctx.drawImage(image, w * (1 + shift), 0, 2 * w, 2 * h, x, y, w - 2, h - 2);
          ctx.fillStyle = '#091315db';
          ctx.fillRect(x, y + h - 27, w - 2, 25);
          ctx.fillStyle = j ? '#b5c8c8' : '#f8cb85';
          ctx.fillText(
            j ? (j === 1 ? 'Three quarter' : 'Profile') : label + '  /  ' + body,
            x + 12,
            y + h - 9,
          );
        }
        return { label, body, triangles: mesh.data.length / 27 };
      });
    },
    { hairStudy, styles },
  );
  await page.screenshot({ path: file });
  if (!styles && !hairStudy && tag === 'after' && process.argv.includes('--compare')) {
    const { readFile } = await import('node:fs/promises');
    const before = await readFile(path.join(out, 'head-study-before.png'));
    await page.evaluate(
      async (source) => {
        const current = document.querySelector('canvas');
        const old = new Image();
        old.src = source;
        await old.decode();
        if (old.width !== current.width || old.height !== current.height)
          throw Error('Different comparison sizes');
        const result = document.createElement('canvas');
        result.width = 1216;
        result.height = 696;
        const ctx = result.getContext('2d');
        ctx.fillStyle = '#0a1416';
        ctx.fillRect(0, 0, result.width, result.height);
        for (const [index, sheet] of [old, current].entries()) {
          const x = 22 + index * 598;
          ctx.fillStyle = index ? '#82d6c3' : '#d7b988';
          ctx.font = '600 15px Segoe UI';
          ctx.fillText(index ? '02    /    MAKEHUMAN     +     NODEUO' : '01    /    PREVIOUS MODEL', x, 33);
          for (let sex = 0; sex < 2; sex++) {
            const y = 54 + sex * 308;
            for (let angle = 0; angle < 2; angle++)
              ctx.drawImage(sheet, (3 * sex + angle) * 288, 0, 286, 292, x + angle * 288, y, 286, 292);
          }
        }
        document.body.replaceChildren(result);
      },
      'data:image/png;base64,' + before.toString('base64'),
    );
    await page.locator('canvas').screenshot({ path: path.join(out, 'heads-before-after.png') });
  }
  assert.deepEqual(errors, []);
  console.table(counts);
  console.log(file);
} finally {
  await browser?.close();
  await vite.close();
}
