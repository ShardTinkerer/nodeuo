import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { afterEach, expect, it, vi } from 'vitest';

let window;
afterEach(async () => { await window?.happyDOM.close(); });

function openAdmin() {
  window = new Window({ url: 'http://admin.local', settings: {
    enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true,
  } });
  window.fetch = async () => ({ ok: false, status: 503 });
  window.document.body.innerHTML = '<main id="list"></main>';
  const source = readFileSync(new URL('../src/admin/admin-core.js', import.meta.url), 'utf8');
  window.eval(source);
  return window.AdminCore;
}

it('keeps filtered virtual lists visible and releases their scroll handlers on destruction', () => {
  openAdmin();
  const host = window.document.getElementById('list');
  const list = new window.AdminCore.VirtualList(host, {
    itemHeight: 30, renderItem: (item) => `<span>${item.name}</span>`,
  });
  list.setItems(Array.from({ length: 1000 }, (_, id) => ({ id, name: `Record ${id}` })));
  list.scrollToIndex(900, 'start');
  list.setItems([{ id: 'filtered', name: 'Filtered record' }]);
  expect(host.scrollTop).toBe(0);
  expect(host.textContent).toBe('Filtered record');
  list.destroy();
  const renders = list.snapshot().renders;
  host.dispatchEvent(new window.Event('scroll'));
  expect(list.snapshot().renders).toBe(renders);
  expect(list.snapshot().items).toBe(0);
  expect(list.snapshot().domNodes).toBe(0);
});

it('isolates tab cancellation from a replacement view requesting the same URL', async () => {
  const { beginView, requestBroker: broker } = openAdmin();
  window.fetch = vi.fn()
    .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new window.DOMException('Aborted', 'AbortError')));
    }))
    .mockResolvedValueOnce(window.Response.json({ fresh: true }));
  const firstSignal = beginView();
  const first = broker.request('GET', '/items', null, { signal: firstSignal });
  const signal = beginView();
  const next = broker.request('GET', '/items', null, { signal });
  const duplicate = broker.request('GET', '/items', null, { signal });
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  await expect(next).resolves.toEqual({ fresh: true });
  await expect(duplicate).resolves.toEqual({ fresh: true });
  await expect(broker.request('GET', '/items', null, { signal: firstSignal }))
    .rejects.toMatchObject({ name: 'AbortError' });
  expect(window.fetch).toHaveBeenCalledTimes(2);
  expect(broker.snapshot()).toMatchObject({ completed: 1, deduped: 1, aborted: 2, inflight: 0 });
});

it('reports permanent request errors once and retries only transient reads', async () => {
  const { requestBroker: broker } = openAdmin();
  window.fetch = vi.fn()
    .mockResolvedValueOnce(window.Response.json({ error: 'denied' }, { status: 403 }))
    .mockResolvedValueOnce(window.Response.json({ error: 'busy' }, { status: 503 }))
    .mockResolvedValueOnce(window.Response.json({ error: 'busy' }, { status: 503 }))
    .mockResolvedValueOnce(window.Response.json({ ok: true }));
  await expect(broker.request('GET', '/private')).rejects.toMatchObject({ status: 403 });
  await expect(broker.request('POST', '/save')).rejects.toMatchObject({ status: 503 });
  await expect(broker.request('GET', '/stats')).resolves.toEqual({ ok: true });
  expect(window.fetch).toHaveBeenCalledTimes(4);
  expect(broker.snapshot()).toMatchObject({ failed: 2, retried: 1, completed: 1 });
});

it('reports a timeout to the active view and never caches truncated JSON', async () => {
  const { requestBroker: broker } = openAdmin();
  window.fetch = vi.fn()
    .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new window.DOMException('Aborted', 'AbortError')));
    }))
    .mockResolvedValueOnce(new window.Response('{', { headers: { 'content-type': 'application/json' } }));
  await expect(broker.request('GET', '/stats', null, { timeoutMs: 5 })).rejects.toMatchObject({ name: 'TimeoutError' });
  await expect(broker.request('GET', '/stats', null, { retries: 0 })).rejects.toThrow();
  expect(broker.snapshot()).toMatchObject({ failed: 2, aborted: 0, cacheEntries: 0 });
});
