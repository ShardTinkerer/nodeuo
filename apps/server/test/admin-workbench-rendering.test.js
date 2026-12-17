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
  registerTab('statistics', render);
  await activate('unlisted');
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

it('renders the upload file name as text and revokes blob URLs on load and error', () => {
  const { previewUpload } = loadDeclarations('assets-workbench.html', ['size', 'previewUpload']);
  const host = document.createElement('div');
  const file = { name: 'Tile <A> & B.png', size: 512 };
  window.URL.createObjectURL = () => 'blob:http://admin.local/preview';
  window.URL.revokeObjectURL = vi.fn();
  previewUpload(host, file);
  expect(host.textContent).toBe('Tile <A> & B.png · 512 B');
  host.querySelector('img').onload();
  previewUpload(host, file);
  host.querySelector('img').onerror();
  expect(window.URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  expect(host.querySelector('img')).toBeNull();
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
