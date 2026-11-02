import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { build } from 'vite';
import { chromium } from 'playwright';

// Exercise real Pixi controls without starting a shard or inventorying the
// multi-gigabyte asset workspace. The menu icons/chrome need no extracted art.
const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../.screenshots/menus/', import.meta.url));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#090b10;color:#d1ad68;font:14px system-ui;overflow:hidden}
canvas{display:block} .caption{position:fixed;bottom:12px;left:16px;pointer-events:none;color:#a99b82}
</style></head><body><div class="caption">NodeUO · menus / keyboard focus / classic context choices</div>
<script type="module">
import { Application } from 'pixi.js';
import { TopBarGump } from '/src/ui/gumps/top-bar-gump.js';
import { PopupMenuGump } from '/src/ui/gumps/popup-menu-gump.js';
import { UIManager } from '/src/ui/ui-manager.js';
import { uiManagerInstance } from '/src/ui/ui-manager-singleton.js';
import { net } from '/src/net/net-client.js';
const app = new Application();
await app.init({width:innerWidth,height:innerHeight,background:0x090b10,antialias:true,autoStart:false});
document.body.append(app.canvas);
const ui = new UIManager(app.stage); uiManagerInstance.set(ui);
const sends=[]; net.send=(packet)=>sends.push([...packet]);
const toolbar=ui.addGump(new TopBarGump(8,8));
const entries=[
  {responseId:1,label:'Open backpack'},
  {responseId:2,label:'Services',children:[
    {responseId:10,label:'Bank storage'}, {responseId:11,label:'Training',flags:1}
  ]},
  {responseId:3,label:'Requires reputation',flags:1},
  {responseId:4,label:'Classic arrow choice',flags:2},
  {responseId:5,label:'A long localized option stays within its row'},
  {responseId:6,label:'Legacy replacement colour',colour:0x3e0}
];
const popup=ui.addGump(new PopupMenuGump({serial:0x1234,entries},28,100));
popup._rows[1].onMouseEnter();
const pet=ui.addGump(new PopupMenuGump({serial:0x2345,entries:[
  {responseId:1,cliloc:3006107,label:'Follow'},
  {responseId:2,cliloc:3006108,label:'Guard'},
  {responseId:3,cliloc:3006111,label:'Stop'},
  {responseId:4,cliloc:3006114,label:'Stay',flags:1},
  {responseId:5,cliloc:3006118,label:'Release'}
]},innerWidth/ui.scale-180,330));
app.render();
globalThis.__menuAudit={app,ui,toolbar,popup,pet,sends,PopupMenuGump};
</script></body></html>`;

let browser;
const fixtureCode = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const fixtureHtml = html.replace(/<script type="module">[\s\S]*?<\/script>/,
  '<script type="module" src="/menu-fixture.js"></script>');
// Compile the real controls once into memory. A cold dev optimizer can stall
// the concurrent ESM graph; the production UI has no dependency on that cache.
const compiled = await build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, minify: false, target: 'es2022',
    rolldownOptions: { input: 'virtual:menu-fixture', output: { entryFileNames: 'menu-fixture.js' } } },
  plugins: [{ name: 'menu-render-fixture',
    resolveId(id) { if (id === 'virtual:menu-fixture') return '\0nodeuo-menu-fixture'; },
    load(id) { if (id === '\0nodeuo-menu-fixture') return fixtureCode; },
  }],
});
const files = new Map((Array.isArray(compiled) ? compiled : [compiled])
  .flatMap(bundle => bundle.output).map(entry => [`/${entry.fileName}`, entry.type === 'chunk' ? entry.code : entry.source]));
assert.ok(files.has('/menu-fixture.js'), 'production menu fixture bundle is missing');
const server = createServer((request, response) => {
  const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
  if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
  const body = pathname === '/__menu-audit' ? fixtureHtml : files.get(pathname);
  if (body == null) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': pathname === '/__menu-audit' ? 'text/html; charset=utf-8'
    : pathname.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
  response.end(body);
});

try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const url = `http://127.0.0.1:${server.address().port}/__menu-audit`;
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!globalThis.__menuAudit, null, { timeout: 15_000 });
    const result = await page.evaluate(() => {
      const { ui, toolbar, popup, pet } = globalThis.__menuAudit;
      const submenu = popup._submenu;
      popup._rows[1].onMouseEnter();
      return {
        fits: (toolbar.x + toolbar.width) * ui.scale <= innerWidth,
        wraps: toolbar._btns.some((button) => button.y > toolbar._btns[0].y),
        submenuY: submenu.y,
        expectedY: popup.y + popup._rows[1].y - 2,
        sameSubmenu: submenu === popup._submenu,
        petRowsFit: pet._rows.every((row) => row.x >= 0 && row.y >= 0
          && row.x + row.width <= pet.width && row.y + row.height <= pet.height),
        disabled: popup._rows[2].acceptMouseInput === false,
        colour: popup._rows[5]._lbl._hue,
      };
    });
    assert.ok(result.fits, `toolbar must fit ${width}px viewport at default UI scale`);
    assert.equal(result.wraps, width === 640);
    assert.equal(result.submenuY, result.expectedY, 'submenu should align with its own row');
    assert.ok(result.sameSubmenu, 'hovering the same entry should reuse the submenu');
    assert.ok(result.petRowsFit, 'radial menu must keep every clickable row inside its bounds');
    assert.ok(result.disabled);
    assert.equal(result.colour, 0x00ff00, 'replacement colour must decode RGB555 rather than a hue index');
    await page.screenshot({ path: `${output}/menu-${width}.png` });
    const choices = await page.evaluate(() => {
      const { popup, ui, sends, PopupMenuGump } = globalThis.__menuAudit;
      popup._rows[3].onClick();
      const arrowResponse = sends.at(-1);
      const menu = ui.addGump(new PopupMenuGump({ serial: 7, entries: [
        { label: 'Parent', children: [{ label: 'Child', responseId: 5 }] },
      ] }, 100, 100));
      menu._rows[0].onMouseEnter();
      menu._submenu._rows[0].onClick();
      const closedTree = !ui.gumps.includes(menu) && !ui.gumps.some((gump) => gump._parentMenu === menu);
      const long = ui.addGump(new PopupMenuGump({ serial: 8, entries: Array.from({ length: 100 },
        (_, i) => ({ label: 'Entry ' + i, responseId: i })) }, 100, 100));
      long._scroll.onWheel(1000);
      return { arrowResponse, closedTree,
        longFits: long.height * ui.scale < innerHeight,
        scrolls: long._scroll.scrollY > 0 };
    });
    assert.equal(choices.arrowResponse[0], 0xbf);
    assert.equal(choices.arrowResponse.at(-1), 4, 'wire arrow entries must send the standard choice');
    assert.ok(choices.closedTree, 'choosing a child must close its entire menu tree');
    assert.ok(choices.longFits && choices.scrolls, 'long context menus must remain scrollable in the viewport');
  }
  assert.deepEqual(errors, [], 'rendered menu must not produce browser errors');
  console.log(`[smoke:menus] ok: toolbar, submenu, classic flags/RGB555, pet radial, scrolling; screenshots ${output}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
