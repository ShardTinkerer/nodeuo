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
  let onLog, onState;
  window.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
  window.uo = {
    defaults: async () => defaults,
    listServices: async () => ({ server: { label: 'Server', group: 'server', running: false, fields: ['UO_CHARACTER_SLOTS'] },
      admin: { label: 'Admin', group: 'admin', hidden: true, fields: ['UO_CHARACTER_SLOTS'] },
      client: { label: 'Client', group: 'client', fields: [] },
      'bridge-out': { label: 'Client TCP Bridge', group: 'bridge', hidden: true,
        fields: ['UO_BRIDGE_PORT', 'UO_BRIDGE_DEFAULT'] } }),
    preflightStatus: async () => ({ uoSourceReady: false, servuoReady: false, ktx2Ready: false }),
    onLog: (callback) => { onLog = callback; },
    onState: (callback) => { onState = callback; },
  };
  window.eval(`${script}
    Object.assign(window, {
      __selectTabForTest: selectTab, __readEnvForTest: readEnvOverride, __loadSettingsForTest: loadSettings,
      __clickService: onServiceClick, __restart: restartActiveTab, __clearLog: clearTabLog, __copyLog: copyActiveTabLogs,
    });`);
  await window.__uoControlPanelReady;
  const flush = () => { for (const callback of frames.splice(0)) callback(); };
  return { window, log: (text, err = false, id = 'server') => onLog({ id, text, err }), flush, onState };
}

test('a late bridge opt-in passes the configured target and port only to the bridge', async () => {
  const { window, onState } = await renderer();
  try {
    const calls = [];
    window.uo.startService = async (id, env) => {
      calls.push([id, { ...env }]);
      onState({ id, running: true });
      return { ok: true };
    };
    window.document.getElementById('env-UO_BRIDGE_DEFAULT').value = 'shard.example:2593';
    window.document.getElementById('env-UO_BRIDGE_PORT').value = '2681';
    await window.__clickService('client');
    assert.deepEqual(calls, [['client', {}]]);
    window.document.getElementById('tcp-enable-client').checked = true;
    await window.__clickService('client');
    await window.__clickService('client');
    assert.deepEqual(calls, [['client', {}],
      ['bridge-out', { UO_BRIDGE_DEFAULT: 'shard.example:2593', UO_BRIDGE_PORT: '2681' }]]);
  } finally { await window.happyDOM.close(); }
});

test('one Server + Admin process gets one tab and one running indicator across mode switches', async () => {
  const { window, onState, log, flush } = await renderer();
  try {
    const calls = [];
    window.uo.startService = async (id, env) => {
      assert.equal(env.UO_LOG_PACKETS, undefined);
      calls.push(['start', id, env.UO_TCP_PORT]);
      onState({ id, running: true });
      return { ok: true };
    };
    window.uo.stopService = async (id) => {
      calls.push(['stop', id]);
      onState({ id, running: false });
      return { ok: true };
    };
    const doc = window.document;
    doc.getElementById('tcp-enable-server').checked = true;
    await window.__clickService('server');
    await window.__clickService('server');
    assert.deepEqual(calls, [['start', 'admin', '2594']]);
    assert.equal(doc.querySelectorAll('.tab[data-tab="server"]').length, 0);
    assert.equal(doc.querySelector('.tab.active').dataset.tab, 'admin');
    assert.equal(doc.getElementById('health-running').textContent, '1 service running');
    log('[tcp#1] connected\n', false, 'admin');
    flush();
    window.__selectTabForTest('__server_tcp__');
    assert.equal(doc.getElementById('pane').textContent, '[tcp#1] connected\n');
    assert.equal(doc.getElementById('tab-restart').disabled, true);
    window.__selectTabForTest('admin');
    doc.getElementById('costart-admin-with-server').checked = false;
    await window.__restart();
    assert.deepEqual(calls.slice(1), [['stop', 'admin'], ['start', 'server', '2594']]);
    assert.equal(doc.querySelector('.tab.active').dataset.tab, 'server');
    assert.equal(doc.getElementById('health-running').textContent, '1 service running');
  } finally { await window.happyDOM.close(); }
});

test('log filters are per tab, copy only matches and discard pending lines on restart', async () => {
  const { window, log, flush } = await renderer();
  try {
    const doc = window.document;
    const query = doc.getElementById('log-query');
    const stderr = doc.getElementById('log-stderr');
    const pane = doc.getElementById('pane');
    window.__selectTabForTest('server');
    log('Ready\nSocket open\n');
    log('Socket error\nMissing file\n', true);
    query.value = 'socket';
    query.dispatchEvent(new window.Event('input'));
    flush();
    assert.equal(pane.textContent, 'Socket open\nSocket error\n');
    stderr.checked = true;
    stderr.dispatchEvent(new window.Event('change'));
    assert.equal(pane.textContent, 'Socket error\n');
    let copied;
    window.navigator.clipboard.writeText = async text => { copied = text; };
    await window.__copyLog();
    assert.equal(copied, 'Socket error\n');
    window.__selectTabForTest('client');
    assert.equal(query.value, '');
    assert.equal(stderr.checked, false);
    window.__selectTabForTest('server');
    assert.equal(query.value, 'socket');
    assert.equal(stderr.checked, true);
    log('Socket stale\n', true);
    window.__clearLog('server');
    flush();
    assert.equal(pane.textContent, '');
    assert.equal(doc.getElementById('tab-copy').disabled, true);
    log('Socket new\n', true);
    flush();
    assert.equal(pane.textContent, 'Socket new\n');
    log('routine\n'.repeat(4000));
    flush();
    assert.equal(pane.textContent, '');
    assert.equal(doc.getElementById('log-count').textContent, '0 / 4000 lines');
  } finally { await window.happyDOM.close(); }
});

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
