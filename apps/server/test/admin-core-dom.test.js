import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';

it('keeps filtered virtual lists visible and releases their scroll handlers on destruction', async () => {
  const window = new Window({ url: 'http://admin.local', settings: {
    enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true,
  } });
  window.fetch = async () => ({ ok: false, status: 503 });
  window.document.body.innerHTML = '<main id="list"></main>';
  const source = readFileSync(new URL('../src/admin/admin-core.js', import.meta.url), 'utf8');
  window.eval(source);
  try {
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
  } finally { await window.happyDOM.close(); }
});
