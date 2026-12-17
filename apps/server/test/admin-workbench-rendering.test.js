import { readFileSync } from 'node:fs';
import { parse } from 'acorn';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const read = name => readFileSync(new URL('../src/admin/' + name, import.meta.url), 'utf8');
let window, document;
beforeEach(() => {
  window = new Window({ url: 'http://admin.local', settings: {
    enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true,
  } });
  document = window.document;
});
afterEach(() => window.happyDOM.close());

// Run just the local UI declarations under test, without booting workers or making network requests.
function loadDeclarations(file, names) {
  const script = /<script(?: type="module")?\s*>([\s\S]*?)<\/script\s*>/i.exec(read(file))[1];
  const body = parse(script, { ecmaVersion: 'latest', sourceType: 'module' }).body;
  const declarations = body.filter(node => names.includes(node.id?.name ?? node.declarations?.[0].id.name));
  expect(declarations).toHaveLength(names.length);
  return window.eval(declarations.map(node => script.slice(node.start, node.end)).join('\n') +
    '\n;({' + names.join(',') + '})');
}

it('opens only registered admin views and logs tab names separately from the format', async () => {
  document.body.innerHTML = '<main id="main"></main>';
  window.AdminCore = { beginView: () => ({ aborted: false }), renderState: vi.fn() };
  window.stopLiveFollow = vi.fn();
  const error = vi.spyOn(window.console, 'error').mockImplementation(() => {});
  const { activate, registerTab } = loadDeclarations('admin-ui.html', [
    'tabs', 'activeView', 'directorDirty', 'logTimer', 'animTimer', 'opsTestPoll', 'activate', 'registerTab',
  ]);
  const render = vi.fn(() => { throw new Error('test failure'); });
  expect(() => registerTab('unsupported', 'not a renderer')).toThrow('Tab renderer must be a function');
  const external = vi.fn();
  registerTab('studio', external);
  await activate('studio');
  expect(external).toHaveBeenCalledOnce();
  registerTab('statistics', render);
  await activate('unlisted');
  await activate('constructor');
  expect(window.stopLiveFollow).not.toHaveBeenCalled();
  await activate('statistics');
  expect(render).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledWith('[admin-ui] tab %s failed', 'statistics', expect.anything());
});

it('treats script paths and source as literal text and preserves initial blank lines', async () => {
  window.eval(read('studio-workbenches.js'));
  const content = '\nconst x = "A & B < C";';
  const request = vi.fn(async () => ({ content, size: 20 }));
  await window.ContentStudioWorkbench.openScriptEditor({ request, canEditCode: false }, 'A <draft> & B.js');
  const source = document.querySelector('[data-script-source]');
  expect(source.value).toBe(content);
  expect(source.readOnly).toBe(true);
  expect(document.querySelector('h3').textContent).toBe('Edit script · A <draft> & B.js');
  expect(document.querySelector('[data-save]').disabled).toBe(true);
  expect(document.querySelector('[data-lines]').textContent).toBe('2 lines');
});

it('renders an animation frame only for numeric action and body identifiers', async () => {
  window.studio = { selected: { value: { bodyId: 12 } } };
  window.AdminCore = { escapeHtml: String };
  document.body.innerHTML = '<div id="editor"><input data-animation-action value="3"></div>';
  const { runStudioTool } = loadDeclarations('studio.html', ['$', 'runStudioTool']);
  const host = document.createElement('div');
  await runStudioTool('animation-frame', host);
  expect(host.querySelector('img').getAttribute('src')).toBe('/api/animations/frame/12/3/0/0');
  document.querySelector('input').value = 'unknown';
  await runStudioTool('animation-frame', host);
  expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toContain('Invalid animation action');
});

function openUpload() {
  const methods = loadDeclarations('assets-workbench.html', ['size', 'pngDimensions', 'previewUpload', 'readPngUpload']);
  const host = document.createElement('div');
  document.body.append(host);
  const drawImage = vi.fn();
  window.HTMLCanvasElement.prototype.getContext = () => ({ drawImage });
  window.createImageBitmap = vi.fn();
  return { ...methods, host, drawImage };
}

function pngFile(width = 1, height = 1) {
  // Only header dimensions vary in tests using the mocked bitmap decoder.
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return new window.File([bytes], 'Tile <A> & B.png', { type: 'image/png' });
}

it('bounds preview resolution, keeps the file name literal and releases the bitmap on success or draw failure', async () => {
  const { previewUpload, host, drawImage, readPngUpload } = openUpload();
  const bitmap = { close: vi.fn() };
  window.createImageBitmap.mockResolvedValue(bitmap);
  const file = pngFile(4096, 4096);
  await previewUpload(host, file);
  expect(host.textContent).toContain('Tile <A> & B.png · 68 B · 4096×4096');
  expect(host.querySelector('canvas')).toMatchObject({ width: 260, height: 260 });
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 260, 260);
  expect(bitmap.close).toHaveBeenCalledOnce();
  drawImage.mockImplementationOnce(() => { throw new Error('Drawing failed'); });
  await previewUpload(host, pngFile(4096, 1));
  expect(host.textContent).toContain('Drawing failed');
  expect(bitmap.close).toHaveBeenCalledTimes(2);
  expect(host.querySelector('canvas')).toBeNull();
  await expect(readPngUpload(pngFile())).resolves.toMatch(/^data:image\/png;base64,iVBOR/);
});

it('rejects invalid PNG sizes, headers and dimensions before decoding or starting a FileReader', async () => {
  const { previewUpload, host, readPngUpload } = openUpload();
  const read = vi.spyOn(window.FileReader.prototype, 'readAsDataURL');
  const wrongChunk = new Uint8Array(await pngFile().arrayBuffer());
  wrongChunk[12] = 0;
  for (const file of [
    { size: 0 }, { size: 6 * 1024 * 1024 + 1 }, new window.File(['short'], 'short.png'),
    new window.File([new Uint8Array(33)], 'invalid.png'), new window.File([wrongChunk], 'invalid.png'),
    pngFile(0, 1), pngFile(1, 0), pngFile(4097, 1), pngFile(1, 4097),
  ]) {
    await previewUpload(host, file);
    await expect(readPngUpload(file)).rejects.toThrow(/PNG/);
  }
  expect(window.createImageBitmap).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});

it('closes late bitmaps without overwriting a replacement preview', async () => {
  const { previewUpload, host, drawImage } = openUpload();
  const pending = Promise.withResolvers();
  const first = { close: vi.fn() }, latest = { close: vi.fn() };
  window.createImageBitmap.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(latest);
  const stale = previewUpload(host, pngFile(32, 32));
  await vi.waitFor(() => expect(window.createImageBitmap).toHaveBeenCalledOnce());
  await previewUpload(host, pngFile(16, 16));
  pending.resolve(first);
  await stale;
  expect(first.close).toHaveBeenCalledOnce();
  expect(latest.close).toHaveBeenCalledOnce();
  expect(drawImage).toHaveBeenCalledOnce();
  expect(host.querySelectorAll('canvas')).toHaveLength(1);
  expect(host.textContent).toContain('16×16');
});

function openEditor() {
  const html = read('editor.html');
  document.body.innerHTML = html.slice(html.indexOf('<dialog id="editor-dialog"'), html.indexOf('<script type="module">'));
  return loadDeclarations('editor.html', ['safeStoredArray', 'editorCard', 'editorDialog', 'ed']).ed;
}

it('keeps prefab names intact in the editor and closes the dialog on cancellation', async () => {
  const ed = openEditor();
  const name = 'Hall <North> & Garden';
  window.api = vi.fn(async () => ({ prefabs: [{ name, sizeX: 2, sizeY: 3, tileCount: 6 }] }));
  const pending = ed.browsePrefabs();
  await vi.waitFor(() => expect(document.querySelector('[data-prefab-name]')).toBeTruthy());
  const card = document.querySelector('[data-prefab-name]');
  expect(card.dataset.prefabName).toBe(name);
  expect(card.querySelector('b').textContent).toBe(name);
  expect(document.querySelector('#prefab-rotation').options.length).toBe(4);
  document.querySelector('[data-dialog-cancel]').click();
  await pending;
  expect(window.api).toHaveBeenCalledOnce();
  expect(document.querySelector('dialog').open).toBe(false);
});

it('renders tile names literally, binds numeric brush IDs and skips invalid records', async () => {
  const ed = openEditor();
  document.body.insertAdjacentHTML('beforeend', '<input id="search"><div id="palette"></div>' +
    '<span id="palette-meta"></span><button id="palette-prev"></button><button id="palette-next"></button>');
  window.api = async () => ({ total: 2, matches: [{ id: 3, name: 'Sand <gold>' }, { id: 'unknown' }] });
  window.drawTilePreview = vi.fn();
  ed.setBrushId = vi.fn();
  await ed.refreshPalette();
  const tiles = document.querySelectorAll('.pal');
  expect(tiles.length).toBe(1);
  expect(tiles[0].classList.contains('active')).toBe(true);
  expect(tiles[0].querySelector('.name').textContent).toBe('Sand <gold>');
  expect(tiles[0].querySelector('.id').textContent).toBe('0x0003');
  tiles[0].click();
  expect(ed.setBrushId).toHaveBeenCalledWith(3);
});
