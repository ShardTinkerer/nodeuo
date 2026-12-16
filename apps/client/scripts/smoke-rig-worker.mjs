// Bundle and exercise only the local rig loader. No shard, private art,
// exported files, listening public interface or persistent browser state.
import { build } from 'vite';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { brotliCompressSync } from 'node:zlib';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = await build({
  configFile: false,
  root,
  publicDir: false,
  logLevel: 'error',
  plugins: [
    {
      name: 'rig-smoke',
      resolveId(id) {
        if (id === 'smoke:rig') return '\0rig';
      },
      load(id) {
        if (id === '\0rig')
          return `
        import {decodeRig,rigJobs,shutdownRigDecoder} from '/src/renderer/diorama-rig-loader.js';
        import {simplifyRigMesh} from '/src/shared/model-rig.js';
        import {prepareRig,drawRig} from '/src/renderer/diorama-rig.js';
        import {createGeometry} from '/src/renderer/diorama-geometry.js';
        window.audit=async()=>{
          const {entries}=await (await fetch('/stock.json')).json();
          const reports=[];
          for (const entry of entries){
            const bytes=new Uint8Array(await (await fetch('/'+entry.asset+'.json')).arrayBuffer());
            const {mesh,residentBytes}=await decodeRig(bytes,entry.asset);
            const lod=simplifyRigMesh(mesh);
            const actor={serial:1,x:0,y:0,z:0,dir:4,stride:0.1,rigLod:1};
            const g=createGeometry(6000);
            drawRig(g,prepareRig({...entry,mesh},actor,450));
            if(!g.finish().data.every(Number.isFinite)||g.count!==lod.faces.length/4 || !(lod.vertices instanceof Int16Array))throw Error('Invalid pose');
            const bad=bytes.slice();
            bad[0]^=1;
            try {await decodeRig(bad,entry.asset);throw Error('Hash accepted');}
            catch(err){if(!/digest/.test(err.message))throw err;}
            reports.push({body:entry.id,triangles:g.count,residentBytes});
          }
          shutdownRigDecoder();
          return {reports,...rigJobs};
        };
      `;
      },
    },
  ],
  build: { write: false, target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { input: 'smoke:rig' } },
});
const modules = new Map();
for (const file of output.output) modules.set('/' + file.fileName, file.code ?? file.source);
const main = output.output.find((f) => f.isEntry);
const content = new Map();
for (const file of [
  'stock',
  ...JSON.parse(await readFile(path.join(root, 'public/client-rigs/stock.json'))).entries.map((r) => r.asset),
]) {
  assert.match(file, /^(stock|[0-9a-f]{64})$/);
  content.set(
    '/' + file + '.json',
    brotliCompressSync(await readFile(path.join(root, 'public/client-rigs', file + '.json'))),
  );
}
const server = createServer((req, res) => {
  const key = req.url;
  if (key === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(`<script type="module" src="/${main.fileName}"></script>`);
  }
  if (modules.has(key)) {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    return res.end(modules.get(key));
  }
  if (content.has(key)) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'br' });
    return res.end(content.get(key));
  }
  res.writeHead(404);
  res.end();
});
let browser;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  for (const enabled of [true, false]) {
    const page = await browser.newPage();
    if (!enabled)
      await page.addInitScript(() => {
        window.Worker = undefined;
      });
    page.on('pageerror', (error) => console.error(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(() => window.audit());
    const models = content.size - 1;
    assert.ok(models >= 3);
    assert.equal(result.reports.length, models);
    assert.equal(result.completed, enabled ? models : 0);
    assert.equal(result.rejected, enabled ? models : 0);
    assert.equal(result.fallback, enabled ? 0 : 2 * models);
    console.log('[rig-worker]', enabled ? 'worker' : 'fallback', JSON.stringify(result));
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
