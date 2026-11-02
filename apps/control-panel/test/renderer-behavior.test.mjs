import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Window } from 'happy-dom';

const html = readFileSync(new URL('../src/renderer.html', import.meta.url), 'utf8');
const script = /<script>([\s\S]*?)<\/script>/i.exec(html)[1];

async function renderer(defaults = {}) {
  const window = new Window({ url: 'http://launcher.local', settings: {
    enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true,
  } });
  window.document.write(html.replace(/<script>[\s\S]*?<\/script>/i, ''));
  const frames = [];
  let onLog;
  window.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
  window.uo = {
    defaults: async () => defaults,
    listServices: async () => ({ server: { label: 'Server', group: 'server', running: false },
      admin: { label: 'Admin', group: 'admin', hidden: true }, client: { label: 'Client', group: 'client' } }),
    preflightStatus: async () => ({ uoSourceReady: false, servuoReady: false, ktx2Ready: false }),
    onLog: (callback) => { onLog = callback; },
    onState() {},
  };
  window.eval(`${script}\nwindow.__selectTabForTest = selectTab; window.__readEnvForTest = readEnvOverride; window.__loadSettingsForTest = loadSettings;`);
  await window.__uoControlPanelReady;
  const flush = () => { for (const callback of frames.splice(0)) callback(); };
  return { window, log: (text) => onLog({ id: 'server', text, err: false }), flush };
}

test('visible logs stay bounded across live output, tab rerenders and suspended animation frames', async () => {
  const { window, log, flush } = await renderer();
  try {
    for (let i = 0; i < 4500; i++) log(`packet-${i}\n`);
    window.__selectTabForTest('server');
    flush();
    const pane = window.document.getElementById('pane');
    assert.equal(pane.childNodes.length, 4000);
    assert.equal(pane.textContent.startsWith('packet-500\n'), true);
    for (let i = 4500; i < 9000; i++) log(`packet-${i}\n`);
    flush();
    assert.equal(pane.childNodes.length, 4000);
    assert.equal(pane.textContent.startsWith('packet-5000\n'), true);
    assert.equal(pane.textContent.endsWith('packet-8999\n'), true);
    log('<img src=x onerror="alert(1)">\n');
    flush();
    assert.equal(pane.querySelector('img'), null);
    assert.match(pane.textContent, /<img src=x/);
  } finally { await window.happyDOM.close(); }
});

test('character-slot settings persist and reach only shard services', async () => {
  const { window } = await renderer({ UO_CHARACTER_SLOTS: '5' });
  try {
    const field = window.document.getElementById('env-UO_CHARACTER_SLOTS');
    assert.equal(field.value, '5');
    field.value = '3';
    window.saveSettings();
    assert.equal(window.localStorage.getItem('uo-UO_CHARACTER_SLOTS'), '3');
    assert.equal(window.__readEnvForTest('server').UO_CHARACTER_SLOTS, '3');
    assert.equal(window.__readEnvForTest('admin').UO_CHARACTER_SLOTS, '3');
    assert.equal(window.__readEnvForTest('client').UO_CHARACTER_SLOTS, undefined);
    field.value = '7';
    window.__loadSettingsForTest();
    assert.equal(field.value, '3');
    window.resetSettings();
    assert.equal(field.value, '5');
  } finally { await window.happyDOM.close(); }
});
