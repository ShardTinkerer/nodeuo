// Content Studio edits sparse overrides. A sample is read-only layout data
// from the web client. Importing one must never publish game state or scripts.
(function installGumpDesigner(global) {
  'use strict';
  // Only the fields of the visual layout are editable here. A workbench
  // always receives a detached working copy, even before the first change.
  const clientKeys = ['frame', 'behavior', 'controlOverrides'];
  const serverKeys = ['controls', 'x', 'y', 'width', 'height', 'noClose', 'noMove', 'noDispose', 'noResize'];
  let comparing = null;
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

  // The generic sender and its five callers already have JSON definitions.
  // Route them to their real source rather than offering an inert override.
  function linkedLayout(record) {
    if (record.source !== 'gumps/server-gumps.js') return;
    return /^server:gumps-server-gumps:open-(race-change|bulk-order|house-secure-info|help-categories|raffle|configured)-gump-\d+$/.exec(record.definitionId)?.[1];
  }

  function layerFor(record) {
    const { override, ...base } = record;
    if (comparing !== record || !override) comparing = null;
    const client = base.scope === 'client';
    const keys = client ? clientKeys : serverKeys;
    const preview = comparing === record;
    const enabled = override?.enabled === true;
    const useCustom = !!override && enabled !== preview;
    const value = structuredClone(base);
    if (useCustom) for (const key of keys) {
      if (Object.hasOwn(override.changes ?? {}, key)) value[key] = structuredClone(override.changes[key]);
    }
    const original = structuredClone(value);
    const link = linkedLayout(base);
    const locked = preview || (!!override && !enabled) || !!link;
    const state = preview ? 'preview' : !override ? 'default' : enabled ? 'active' : 'paused';
    const labels = {
      default: ['Default', 'Your first edit creates an override for this window.'],
      active: ['Override on', 'Switch to the default at any time. Your edits will be kept.'],
      paused: ['Default in use', 'Your edits are kept. Enable the override to continue editing.'],
      preview: [enabled ? 'Default preview' : 'Override preview', 'Read only. Previewing does not switch the published version.'],
    };
    function toolbar(canEdit) {
      if (link) return `<section class="gump-layer-bar" data-layer-state="linked">
        <div><strong>Shared layout</strong><span>This script sends a layout defined in the Layouts catalogue.</span></div>
        <button data-layer-action="linked">Open ${link === 'configured' ? 'Layouts' : link}</button></section>`;
      const [title, help] = labels[state];
      const previewLabel = preview ? 'Return to draft' : enabled ? 'View defaults' : 'Preview override';
      return `<section class="gump-layer-bar" data-layer-state="${state}" aria-label="Window override">
        <div><strong>${title}</strong><span>${!canEdit && !override ? 'Read-only catalogue' : help}</span></div>
        ${override ? `<button data-layer-action="preview" data-local-action="compare" aria-pressed="${preview}">${previewLabel}</button>` : ''}
        ${override && canEdit && !preview ? `
          <button type="button" class="layer-switch" data-layer-action="toggle">${enabled ? 'Use default' : 'Enable override'}</button>
          <button type="button" class="danger" data-layer-action="remove">Delete override</button>` : ''}
      </section>`;
    }
    // Top-level replacements keep arrays ordered. Returning an edited
    // element to its original state removes the last change automatically.
    function commit(save) {
      if (locked || keys.every(key => same(value[key], original[key]))) return;
      const changes = {};
      for (const key of keys) {
        if (value[key] !== undefined && !same(value[key], base[key])) changes[key] = structuredClone(value[key]);
      }
      save(Object.keys(changes).length ? { enabled: true, changes } : null);
    }
    function wire({ root, canEdit, rerender, save, openLinked }) {
      for (const field of root.querySelectorAll('[data-quick-path]')) {
        if (!keys.includes(field.dataset.quickPath.split('.')[0])) field.disabled = true;
      }
      for (const button of root.querySelectorAll('[data-layer-action]')) {
        button.onclick = () => {
          const action = button.dataset.layerAction;
          if (action === 'linked') return openLinked(link);
          if (!override) return;
          if (action === 'preview') {
            comparing = preview ? null : record;
            return rerender();
          }
          if (!canEdit || preview) return;
          if (action === 'toggle') save({ ...override, enabled: !enabled });
          if (action === 'remove' && global.confirm('Delete only this window’s override? The default will be used. You can undo this before publishing.')) save(null);
        };
      }
    }
    return { base, value, locked, link, toolbar, commit, wire };
  }

  function bulkLayers({ records, showDialog, apply }) {
    const rows = records.map(record => record.value).filter(row => row && !linkedLayout(row));
    const on = rows.filter(row => row.override?.enabled).length;
    const off = rows.filter(row => row.override?.enabled === false).length;
    const fields = rows[0]?.scope === 'client' ? clientKeys : serverKeys;
    const root = showDialog('Overrides in filtered windows', `
      <p>${rows.length} windows · ${on} active · ${off} paused</p>
      <p>Changes stay in the draft until you publish. Switching versions keeps your edits.</p>
      <div class="row"><button data-batch="off" ${on ? '' : 'disabled'}>Use defaults (${on})</button>
        <button data-batch="on" ${off ? '' : 'disabled'}>Enable overrides (${off})</button></div>
      <details style="margin-top:16px"><summary>Apply a visual patch</summary>
        <p>Each supplied section or array replaces that section in the selected overrides. Paused windows stay paused.</p>
        <p>Allowed fields · ${fields.join(', ')}</p>
        <textarea data-patch aria-label="Visual fields" style="min-height:110px">{}</textarea>
        <button data-batch="patch">Apply to draft</button>
      </details><div class="admin-inline-error" data-patch-error></div>`);
    for (const button of root.querySelectorAll('[data-batch]')) button.onclick = () => {
      try {
        const mode = button.dataset.batch;
        const patch = mode === 'patch' ? JSON.parse(root.querySelector('[data-patch]').value) : null;
        if (mode === 'patch' && (!patch || typeof patch !== 'object' || Array.isArray(patch)
            || !Object.keys(patch).length || Object.keys(patch).some(k => !fields.includes(k)))) {
          throw Error('Enter a JSON object with one or more of the allowed visual fields.');
        }
        const edits = [];
        for (const row of rows) {
          const old = row.override;
          if (!patch && (!old || old.enabled === (mode === 'on'))) continue;
          const next = patch
            ? { enabled: old?.enabled ?? true, changes: { ...old?.changes, ...structuredClone(patch) } }
            : { ...old, enabled: mode === 'on' };
          if (!same(old, next)) edits.push([row, next]);
        }
        if (!edits.length) throw Error('No matching changes.');
        if (!global.confirm('Update overrides for ' + edits.length + ' filtered windows in this draft?')) return;
        comparing = null;
        apply(edits);
        root.remove();
      } catch (error) { root.querySelector('[data-patch-error]').textContent = error.message; }
    };
  }

  const imported = new Map();
  let samples, pending;
  const view = { id: '', selected: '', zoom: 0, grid: 1, filter: '', scroll: 0 };
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const size = (n, fallback) => clamp(Number(n) || fallback, 1, 8192);
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const pathOf = row => Array.isArray(row.path) ? row.path.join('.') : String(row.path ?? '').replaceAll('/', '.');
  const labelOf = row => row.controlId || row.caption || row.className || pathOf(row) || 'Control';
  const sampleFor = id => imported.get(id) ?? samples?.get(id);
  const matches = (item, target) => {
    if (item.controlId) return item.controlId === target.controlId;
    if (pathOf(item)) return pathOf(item) === pathOf(target);
    return item.className === target.className && number(item.classIndex) === number(target.classIndex);
  };
  const selector = target => target.controlId ? { controlId: target.controlId } : { path: pathOf(target) };

  // Parent-relative offsets are also used by the live client. Only the
  // drawing coordinate is absolute. Persisting it would offset children twice.
  function model(value) {
    const sample = sampleFor(value.definitionId);
    const overrides = value.controlOverrides ?? [];
    const frame = value.frame ?? {};
    const base = sample?.frame ?? frame;
    const dimensions = frame.enabled ? frame : base;
    const w = size(dimensions.width, size(base.width, 320));
    const h = size(dimensions.height, size(base.height, 240));
    const targets = (sample?.controls ?? []).map(t => ({ target: t, key: 'p' + pathOf(t), index: -1 }));
    for (const [index, edit] of overrides.entries()) {
      let row = targets.find(r => matches(edit, r.target));
      if (!row) {
        row = { target: {}, key: 'o' + index, manual: true };
        targets.push(row);
      }
      row.index = index;
      row.edit = edit;
    }
    const byPath = new Map();
    for (const row of targets) {
      const t = row.target;
      const applied = row.edit?.enabled !== false;
      const c = { ...t };
      if (applied) for (const [key, val] of Object.entries(row.edit ?? {})) {
        if (val != null && val !== '') c[key] = val;
      }
      const path = pathOf(t);
      const parent = path.includes('.') ? byPath.get(path.slice(0, path.lastIndexOf('.'))) : null;
      row.x = number(c.x); row.y = number(c.y);
      row.left = row.x + (parent?.left ?? 0);
      row.top = row.y + (parent?.top ?? 0);
      row.width = size(c.width, 80); row.height = size(c.height, 24);
      row.hidden = parent?.hidden || c.visible === false;
      row.overflow = row.left < 0 || row.top < 0 || row.left + row.width > w || row.top + row.height > h;
      row.name = labelOf({ ...row.edit, ...t });
      row.control = c;
      row.caption = c.text ?? c.caption ?? row.name;
      row.kind = /label|text/i.test(c.className) || c.text != null ? 'text'
        : /button|action|btn/i.test(c.className) ? 'button'
          : /pic|image|frame|tile/i.test(c.className) || c.gumpId ? 'image' : 'box';
      if (path) byPath.set(path, row);
    }
    for (const path of byPath.keys()) {
      const parent = byPath.get(path.slice(0, path.lastIndexOf('.')));
      if (path.includes('.') && parent) parent.composite = true;
    }
    return { sample, w, h, targets, overrides, selected: targets.find(row => row.key === view.selected) };
  }

  function render(value, { quickField, esc }) {
    const id = value.definitionId;
    if (view.id !== id) Object.assign(view, { id, selected: '', filter: '', scroll: 0, top: 0, left: 0, windowOpen: false });
    const { sample, w, h, targets, overrides, selected } = model(value);
    const windowFrame = value.frame ?? {};
    const frameField = (label, key) => quickField(label, 'frame.' + key, windowFrame[key], 'number');
    const behavior = value.behavior ?? {};
    const button = (action, label, attrs = '') => `<button type="button" data-local-action="${action}" ${attrs}>${label}</button>`;
    const options = (values, chosen) => values.map(([val, text]) =>
      `<option value="${esc(val)}" ${String(chosen) === String(val) ? 'selected' : ''}>${esc(text)}</option>`).join('');
    const boxes = targets.map((r, i) => {
      const active = r === selected;
      const c = r.control;
      const style = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;`
        + `font-size:${clamp(number(c.fontSize) || 12, 8, 48)}px;font-weight:${clamp(number(c.fontWeight) || 500, 300, 800)};`
        + (c.hue != null && c.className === 'Label' ? `color:#${(number(c.hue) & 0xffffff).toString(16).padStart(6,'0')};` : '')
        + `opacity:${r.hidden ? .22 : clamp(c.opacity ?? 1, .12, 1)}`;
      // Decorative or composite controls sit behind their children. They
      // remain selectable from the list even when the hit regions overlap.
      const showText = !r.composite && r.width >= 24 && r.height >= 10
        && (c.text != null || c.caption != null || r.manual);
      const muted = r.composite || r.width >= w * .9 && r.height >= h * .8;
      return `<div data-gump-control="${i}" data-kind="${r.kind}" class="lg-node ${muted ? 'backing' : ''} ${active ? 'chosen' : ''} ${r.overflow ? 'overflow' : ''}"
        style="${style}" title="${esc(r.name)} · ${r.x}, ${r.y} · ${r.width} × ${r.height}">
        ${showText ? `<span>${esc(r.caption)}</span>` : ''}${active ? '<i data-resize-handle></i>' : ''}</div>`;
    }).join('');
    const layers = targets.map((r, i) =>
      `<button type="button" data-layer="${i}" class="${r.index >= 0 ? 'client-control-override' : ''}"
         aria-pressed="${r === selected}" title="${esc(r.name)} · ${esc(r.control.className ?? '')} · ${esc(pathOf(r.control))}">
         <span>${r.hidden ? '◌' : r.index < 0 ? '◇' : '◆'}</span><b>${esc(r.name)}</b>
         <small>${esc(pathOf(r.control) || r.control.className || 'ID')}</small></button>`).join('');
    const field = (label, key, val, type = 'number', attrs = '') =>
      `<label>${esc(label)}<input data-prop="${key}" type="${type}" value="${esc(val ?? '')}" ${attrs}></label>`;
    const inspector = r => {
      if (!r) return `<header>Window</header><p>Choose an element on the canvas or in the layer list. Drag to move it. Arrow keys move by one pixel, Shift moves by ten.</p>
        ${button('window', 'Edit frame and behavior') }`;
      const c = r.control, isLabel = c.className === 'Label';
      const edit = r.edit ?? {};
      const reference = [c.controlId, c.className, pathOf(c) && 'Path ' + pathOf(c)].filter(Boolean).join(' · ');
      const art = (title, key, kind) => `<div class="lg-art">${field(title, key, c[key] ?? (key === 'gumpId' ? c.artId : ''), 'number', 'min="0" max="65535"')}
        <button type="button" data-browse-art="${kind}" data-key="${key}" title="Browse ${title}" aria-label="Browse ${title}">…</button></div>`;
      return `<header>${esc(r.name)}</header><small>${esc(reference)}</small>
        <fieldset data-edit>
          <div class="lg-fields">
            ${field('X', 'x', r.x)}${field('Y', 'y', r.y)}
            ${field('Width', 'width', r.width, 'number', 'min="1" max="4096"')}
            ${field('Height', 'height', r.height, 'number', 'min="1" max="4096"')}
            ${field('Opacity', 'opacity', c.opacity ?? c.alpha ?? 1, 'number', 'min="0" max="1" step="0.05"')}
            ${field('Page', 'page', c.page ?? 0, 'number', 'min="0"')}
          </div>
          <div class="lg-checks"><label><input type="checkbox" data-prop="visible" ${c.visible !== false ? 'checked' : ''}>Visible</label>
          ${r.index >= 0 ? `<label><input type="checkbox" data-prop="enabled" ${edit.enabled !== false ? 'checked' : ''}>Override on</label>` : ''}</div>
          ${isLabel || r.manual || r.kind === 'button' || edit.text != null ? field('Text', 'text', edit.text ?? '', 'text', `placeholder="${esc(r.target.caption || 'Keep runtime text')}"`) : ''}
          ${isLabel ? `<div class="lg-fields">
            ${field('Size', 'fontSize', c.fontSize ?? '', 'number', 'min="8" max="48"')}
            <label>Weight<select data-prop="fontWeight">${options([['','Auto'],[400,'Regular'],[500,'Medium'],[600,'Semibold'],[700,'Bold']], c.fontWeight ?? '')}</select></label>
            ${field('Text color','hue','#' + ((c.hue ?? 0xfff0c0) & 0xffffff).toString(16).padStart(6,'0'),'color')}
          </div>` : ''}
          ${r.manual || r.kind === 'image' ? `<details><summary>Artwork</summary>
            ${art('Gump ID','gumpId','gump') }${art('Item ID','itemId','item') }${art('Hue','hue','hue')}
          </details>` : ''}
          ${r.index >= 0 ? button('reset',r.manual ? 'Remove override' : 'Reset element','class="danger"') : ''}
        </fieldset>`;
    };
    const source = imported.has(id) ? 'In-game snapshot' : sample ? 'Client sample' : !samples ? 'Loading…' : 'Manual layout';
    return `<section class="local-gumps" data-special-editor="client-gump">
      <div class="lg-toolbar">
        <b>${esc(source)}</b><span>${w} × ${h}</span>
        <label>Zoom<select data-zoom>${options([[0,'Fit'],[.5,'50%'],[.75,'75%'],[1,'100%'],[1.25,'125%'],[1.5,'150%'],[2,'200%']],view.zoom)}</select></label>
        <label>Snap<select data-grid>${options([1,2,5,10].map(v=>[v,v+' px']),view.grid)}</select></label>
        ${button('import','Load snapshot')}<input type="file" accept=".json,application/json" hidden data-local-file>
        ${imported.has(id) ? button('clear','Use sample') : ''}
      </div>
      <div class="lg-layout">
        <div class="lg-canvas" data-canvas>
          <div data-scroll-box><div class="lg-frame" data-client-gump-stage tabindex="0" aria-label="Local window layout" style="width:${w}px;height:${h}px">
            ${boxes || `<div class="lg-empty"><b>${esc(value.name)}</b><span>${!samples ? 'Loading controls…' : 'Load a snapshot from the client to see its controls.'}</span></div>`}
          </div></div>
        </div>
        <aside class="lg-side">
          <div class="lg-inspect">${inspector(selected)}</div>
          <div class="lg-layers"><header>Layers · ${targets.length} <small>${overrides.length} changed</small></header>
            <input data-search type="search" aria-label="Filter layers" placeholder="Find name, ID, path or class" value="${esc(view.filter)}">
            <div data-layer-list>${layers || '<p>No sample controls</p>'}</div>
            <button type="button" data-add-client-control>＋ Map by ID or path</button>
          </div>
        </aside>
      </div>
      <div class="lg-legend"><span>◇ Client default</span><span>◆ Override</span><span>◌ Hidden</span><span>Red outline · exceeds frame</span></div>
      <details class="lg-settings" data-window><summary>Frame and window behavior</summary>
        <div class="quick-grid">
          ${quickField('Override frame','frame.enabled',windowFrame.enabled ?? false,'boolean')}
          ${frameField('X','x')}${frameField('Y','y')}
          ${frameField('Width','width')}${frameField('Height','height')}
          ${frameField('Opacity','opacity')}
          ${button('reset-frame','Reset frame')}
        </div>
        <div class="quick-grid">
          ${quickField('Override behavior','behavior.enabled',behavior.enabled ?? false,'boolean')}
          ${[['canMove','Movable'],['canClose','Closable'],['canCloseWithEsc','Esc to close'],['canCloseWithRMB','Right click to close']].map(([key,title])=>quickField(title,'behavior.'+key,behavior[key]??true,'boolean')).join('')}
        </div>
      </details>
      <details class="lg-settings"><summary>Mapping and source</summary>
        <p class="muted">JavaScript changes affect the original window and are separate from its visual override.</p>
        <div class="quick-grid">${[['definitionId','Definition ID'],['name','Display name'],['className','JavaScript class'],['type','Runtime type'],['source','Source module']].map(([key,title])=>quickField(title,key,value[key])).join('')}
          ${quickField('Abstract base','abstract',value.abstract??false,'boolean')}</div>
        <button type="button" data-open-client-gump-source>Open JavaScript source</button>
      </details>
      <p class="muted">The canvas shows control geometry. Positions are relative to the parent. Open the client with <code>?gumpStudio=1</code> and export open windows for a different game state. After publishing, reload the catalogue in the client.</p>
    </section>`;
  }

  // A file supplied by the browser describes positions, never JavaScript,
  // account details or a replacement for the editable catalogue.
  function readSnapshot(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data) || !data.length || data.length > 256) throw Error('Expected an array of open local windows.');
    for (const window of data) {
      if (!window || window.scope !== 'client' || !/^client:[\w.-]+$/.test(window.definitionId)
        || !Array.isArray(window.controls) || window.controls.length > 4096
        || !Number.isFinite(window.frame?.width) || !Number.isFinite(window.frame?.height)) throw Error('Invalid local window.');
      for (const c of window.controls) {
        if (!c || !/^\d+([./]\d+)*$/.test(pathOf(c)) || ![c.x,c.y,c.width,c.height].every(Number.isFinite)
          || ['className','caption','text','controlId'].some(k => c[k] != null && typeof c[k] !== 'string')) {
          throw Error('Invalid element in the snapshot.');
        }
      }
    }
    return data;
  }

  function wire(ctx, { openSource, pick }) {
    const root = ctx.root.querySelector('[data-special-editor="client-gump"]');
    if (!root) return;
    if (!samples) {
      root.querySelector('[data-add-client-control]').disabled = true;
      pending ??= ctx.request('GET', '/admin-assets/studio-gump-samples.json')
        .then(rows => { samples = new Map(rows.map(row => [row.definitionId, row])); })
        .catch(error => {
          pending = null;
          if (error?.name !== 'AbortError') samples = new Map();
        });
      pending.then(() => {
        if (root.isConnected) {
          if (samples) ctx.rerender();
          else wire(ctx, {openSource, pick});
        }
      });
      if (!samples) return;
    }
    const value = ctx.value;
    const { targets, w, h, sample, selected, overrides } = model(value);
    const el = key => root.querySelector('[' + key + ']');
    const on = (name, fn) => el('data-local-action="' + name + '"')?.addEventListener('click', fn);
    const canvas = el('data-canvas'), stage = el('data-client-gump-stage');
    const list = el('data-layer-list');
    const disabled = !ctx.canEdit;
    const toast = (msg, type = 'error') => global.AdminCore.toast(msg, type);
    const keep = () => {
      view.scroll = list.scrollTop;
      view.left = canvas.scrollLeft; view.top = canvas.scrollTop;
      view.windowOpen = el('data-window').open;
    };
    const refresh = (edit = false, focus = false) => {
      keep();
      if (edit) ctx.mutated({ rerender: true }); else ctx.rerender();
      if (focus) ctx.root.querySelector('[data-client-gump-stage]')?.focus({ preventScroll: true });
    };
    const change = (row, patch, focus = false) => {
      if (disabled || !row) return;
      const item = row.edit ? { ...row.edit } : { enabled: true, ...selector(row.target) };
      for (const [k,v] of Object.entries(patch)) {
        if (v == null) delete item[k]; else item[k] = v;
      }
      if (row.edit && JSON.stringify(item) === JSON.stringify(row.edit)) return;
      ctx.beforeMutate();
      const edits = value.controlOverrides ??= [];
      if (row.index < 0) edits.push(item); else edits[row.index] = item;
      view.selected = row.key;
      refresh(true, focus);
    };

    let zoom;
    function fit() {
      zoom = view.zoom || clamp(Math.min((canvas.clientWidth - 36) / w, (canvas.clientHeight - 36) / h), .1, 1);
      stage.style.transform = 'scale(' + zoom + ')';
      stage.parentElement.style.width = w * zoom + 'px';
      stage.parentElement.style.height = h * zoom + 'px';
    }
    fit();
    canvas.scrollTo(view.left || 0, view.top || 0);
    // Keep observers local to the current editor. A record switch replaces
    // the subtree and can happen before the next browser resize event.
    view.resize?.disconnect();
    view.resize = new ResizeObserver(fit);
    view.resize.observe(canvas);
    el('data-zoom').onchange = e => { view.zoom = Number(e.target.value); fit(); };
    el('data-grid').onchange = e => { view.grid = Number(e.target.value); };
    on('clear', () => { imported.delete(value.definitionId); view.selected = ''; refresh(); });
    el('data-open-client-gump-source').onclick = openSource;
    const windowPanel = el('data-window');
    windowPanel.open = !!view.windowOpen;
    windowPanel.ontoggle = () => { if (windowPanel.isConnected) view.windowOpen = windowPanel.open; };
    on('window', () => { windowPanel.open = true; windowPanel.scrollIntoView({block:'nearest'}); });
    on('import', () => el('data-local-file').click());
    el('data-local-file').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      try {
        if (file.size > 4 * 1024 * 1024) throw Error('Snapshot exceeds 4 MB.');
        const rows = readSnapshot(await file.text());
        if (!root.isConnected) return;
        for (const row of rows) imported.set(row.definitionId, row);
        view.selected = '';
        if (rows.some(item => item.definitionId === value.definitionId)) refresh();
        else if (!ctx.jumpToDefinition(rows[0].definitionId)) throw Error('No matching local window in this catalogue.');
        toast('Loaded ' + rows.length + ' window(s) for this preview.', 'success');
      } catch (error) { toast(error.message); }
    };

    const select = row => {
      view.selected = row?.key || '';
      refresh(false, true);
    };
    const filter = () => {
      view.filter = el('data-search').value;
      const needle = view.filter.toLowerCase().trim();
      for (const item of list.children) item.hidden = !item.title.toLowerCase().includes(needle);
    };
    el('data-search').oninput = filter;
    filter();
    list.scrollTop = view.scroll;
    list.onclick = e => {
      const b = e.target.closest('[data-layer]');
      if (b) select(targets[b.dataset.layer]);
    };
    stage.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); select(null); return; }
      if (disabled || !selected || e.ctrlKey || e.metaKey || e.altKey) return;
      const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (!delta) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      change(selected,{x:selected.x+delta[0]*step,y:selected.y+delta[1]*step},true);
    };
    stage.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary) return;
      const node = e.target.closest('[data-gump-control]');
      if (!node) { if (selected) select(null); return; }
      const row = targets[node.dataset.gumpControl];
      if (!row) return;
      e.preventDefault();
      if (disabled) { select(row); return; }
      const resize = !!e.target.closest('[data-resize-handle]');
      const step = e.altKey ? 1 : view.grid;
      const quantize = n => Math.round(n / step) * step;
      node.setPointerCapture(e.pointerId);
      node.classList.add('chosen');
      let patch;
      node.onpointermove = move => {
        const dx = quantize((move.clientX - e.clientX)/zoom);
        const dy = quantize((move.clientY - e.clientY)/zoom);
        if (!dx && !dy && !patch) return;
        if (resize) {
          patch = { width:size(row.width + dx, 1), height:size(row.height + dy, 1) };
          node.style.width = patch.width + 'px'; node.style.height = patch.height + 'px';
        } else {
          patch = { x:row.x + dx, y:row.y + dy };
          node.style.left = row.left + dx + 'px'; node.style.top = row.top + dy + 'px';
        }
      };
      node.onpointerup = () => patch ? change(row,patch,true) : select(row);
      node.onpointercancel = () => refresh();
    };
    for (const input of root.querySelectorAll('fieldset[data-edit], [data-add-client-control], [data-quick-path], [data-local-action="reset-frame"]')) input.disabled = disabled;
    if (disabled) return;

    // Unset fields follow the client. A width-only edit must not pin the
    // window to a sample position or activate an obsolete catalog size hint.
    const ranges = { x:[-32768,32767], y:[-32768,32767], width:[1,8192], height:[1,8192], opacity:[0,1] };
    for (const [key, [min, max]] of Object.entries(ranges)) {
      const field = root.querySelector('[data-quick-path="frame.' + key + '"]');
      field.min = min; field.max = max; field.step = key === 'opacity' ? '.01' : 'any';
      field.placeholder = String(sample?.frame?.[key] ?? 'Auto');
      field.addEventListener('change', e => {
        e.stopImmediatePropagation();
        if (!field.reportValidity()) return;
        ctx.beforeMutate();
        const frame = value.frame?.enabled ? { ...value.frame } : { enabled:true };
        if (field.value === '') delete frame[key];
        else frame[key] = field.valueAsNumber;
        value.frame = frame;
        refresh(true);
      },true);
    }
    on('reset-frame', () => {
      ctx.beforeMutate();
      value.frame = structuredClone(ctx.base?.frame ?? { enabled:false });
      refresh(true);
    });
    for (const input of root.querySelectorAll('[data-prop]')) input.onchange = () => {
      if (!input.reportValidity()) return;
      let v = input.value;
      if (input.type === 'checkbox') v = input.checked;
      else if (input.type === 'color') v = parseInt(v.slice(1),16);
      else if (v === '') v = null;
      else if (input.type === 'number' || input.tagName === 'SELECT') v = Number(v);
      change(selected,{[input.dataset.prop]:v});
    };
    for (const b of root.querySelectorAll('[data-browse-art]')) {
      b.onclick = () => pick(b.dataset.browseArt, id => change(selected,{[b.dataset.key]:id}));
    }
    on('reset', () => {
      if (!selected || selected.index < 0) return;
      ctx.beforeMutate();
      const original = ctx.base?.controlOverrides?.find(entry => matches(entry, selected.edit));
      if (original) overrides[selected.index] = structuredClone(original);
      else overrides.splice(selected.index,1);
      if (selected.manual) view.selected='';
      refresh(true);
    });
    el('data-add-client-control').onclick = () => {
      const dialog = document.createElement('dialog');
      dialog.className = 'lg-map-dialog';
      dialog.innerHTML = `<form><h3>Map a local control</h3>
        <label>Match by<select name="kind"><option value="controlId">Stable ID</option><option value="path">Child path</option><option value="className">Class name</option></select></label>
        <label>Identifier<input name="target" autofocus required maxlength="160" placeholder="status-label"></label>
        <label hidden>Occurrence, from zero<input name="occurrence" type="number" value="0" min="0" max="4095"></label>
        <p>Use an existing element. Its action stays in the client.</p>
        <div class="row"><button type="button">Cancel</button><button type="submit" class="primary">Map control</button></div></form>`;
      document.body.append(dialog);
      const form = dialog.querySelector('form');
      const {kind,target,occurrence} = form.elements;
      kind.onchange = () => {
        occurrence.parentElement.hidden = kind.value !== 'className';
        target.placeholder = {controlId:'status-label',path:'0.2',className:'Label'}[kind.value];
        target.setCustomValidity('');
      };
      target.oninput = () => target.setCustomValidity('');
      form.querySelector('button').onclick = () => dialog.close();
      dialog.onclose = () => dialog.remove();
      form.onsubmit = e => {
        e.preventDefault();
        const key = target.value.trim();
        if (!key || kind.value === 'path' && !/^\d+([./]\d+)*$/.test(key)) {
          target.setCustomValidity('Enter a valid ID or a numeric path such as 0.2');
          target.reportValidity(); return;
        }
        const item = {enabled:true,[kind.value]:key};
        if (kind.value === 'className') item.classIndex = Number(occurrence.value);
        dialog.close();
        const known = targets.find(r=>matches(item,r.manual ? r.edit : r.target));
        if (known) {select(known);return;}
        ctx.beforeMutate();
        const edits = value.controlOverrides ??= [];
        view.selected = 'o' + edits.length;
        edits.push(item);
        refresh(true);
      };
      dialog.showModal();
    };
  }
  global.StudioGumps = { render, wire, layerFor, bulkLayers };
})(globalThis);
