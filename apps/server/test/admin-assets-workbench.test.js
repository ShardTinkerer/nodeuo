import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';

it('ignores asset catalogue and detail responses from an earlier selection', async () => {
  const html = readFileSync(new URL('../src/admin/assets-workbench.html', import.meta.url), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/i.exec(html)[1].replace(/init\(\);\s*$/, '');
  const window = new Window({ url: 'http://admin.local', settings: {
    enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true,
  } });
  window.document.write(html.replace(/<script>[\s\S]*?<\/script>/i, ''));
  let finishCatalogue;
  let finishDetail;
  const requests = [];
  const response = (data) => ({ status: 200, ok: true, json: async () => data });
  window.fetch = async (url) => {
    requests.push(url);
    if (url.includes('/entries/multi')) return new Promise((resolve) => { finishCatalogue = resolve; });
    if (url.includes('/entry/multi/1')) return new Promise((resolve) => { finishDetail = resolve; });
    return response({ entries: [], total: 0, filtered: 0, mtime: 0 });
  };
  window.eval(`${script}\nwindow.__workbenchTest = { state, selectKind, selectEntry };`);
  const workbench = window.__workbenchTest;
  workbench.state.catalog = { modules: [{ kind: 'multi' }, { kind: 'animation' }, { kind: 'static' }] };
  try {
    const earlierCatalogue = workbench.selectKind('multi');
    await workbench.selectKind('animation');
    finishCatalogue(response({ entries: [{ id: '0' }], total: 1, filtered: 1 }));
    await earlierCatalogue;
    expect(workbench.state.kind).toBe('animation');
    expect(workbench.state.entries).toHaveLength(0);
    expect(requests.some((url) => url.includes('/entry/animation/0'))).toBe(false);

    workbench.state.kind = 'multi';
    const earlierDetail = workbench.selectEntry('1');
    await workbench.selectKind('static');
    finishDetail(response({ id: '1', value: [] }));
    await earlierDetail;
    expect(workbench.state.kind).toBe('static');
    expect(workbench.state.selected).toBeNull();
  } finally { await window.happyDOM.close(); }
});
