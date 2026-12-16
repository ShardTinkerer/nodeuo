// Shared by the sprite/animation workbench and the Content Studio picker.
// Only launch the full WebGL bundle on demand, in the same admin session.
(() => {
  const families = new Map([
    ['static', 'art'],
    ['item', 'art'],
    ['animation', 'body'],
    ['body', 'body'],
    ['multi', 'multi'],
  ]);
  let enabled = false,
    readOnly = false,
    models,
    revision = 0;
  const accepts = (kind) => enabled && families.has(kind);
  const valid = (id) => /^\d{1,5}$/.test(id) && Number(id) <= 65535;
  const hex = (id) => '0x' + Number(id).toString(16).padStart(4, '0').toUpperCase();

  async function refresh() {
    const request = ++revision;
    try {
      const result = await fetch('/api/studio/client-models?summary=1', { cache: 'no-store' });
      if (!result.ok) throw Error();
      const data = await result.json();
      if (request !== revision) return;
      const summary = new Map();
      for (const { kind, id, variant, starter } of data.entries) {
        const key = kind + '/' + id;
        const row = summary.get(key) ?? { base: false, variants: 0 };
        if (starter) row.starter = true;
        else if (variant) row.variants++;
        else row.base = true;
        summary.set(key, row);
      }
      models = summary;
      readOnly = data.readOnly;
    } catch {
      if (request !== revision) return;
      models = null; // Never report an unreadable catalogue as all defaults.
    }
    for (const badge of document.querySelectorAll('[data-model-key]')) mark(badge);
  }
  function init(session) {
    enabled = session?.scopes?.administer === true;
    if (enabled) void refresh();
  }
  function mark(badge) {
    const row = models?.get(badge.dataset.modelKey);
    const variants = row?.variants ?? 0;
    const message = !models
      ? models === null
        ? 'Status unavailable'
        : 'Checking models…'
      : (row?.base ? 'Published override' : row?.starter ? 'Animated starter rig' : 'Automatic model') +
        (variants ? ' · ' + variants + (variants === 1 ? ' variant' : ' variants') : '');
    badge.title = message;
    badge.classList.toggle('assigned', !!row);
    if (badge.classList.contains('model-status')) {
      badge.textContent = (readOnly ? 'GM Land · Read only · ' : '') + message;
    } else {
      badge.hidden = !row;
      badge.textContent = '3D';
      badge.setAttribute('aria-label', message);
    }
  }
  function badgeFor(kind, id, full = false) {
    const badge = document.createElement('span');
    badge.className = full ? 'model-status' : 'model-badge';
    badge.dataset.modelKey = families.get(kind) + '/' + Number(id);
    mark(badge);
    return badge;
  }
  function badges(root, kind) {
    if (!accepts(kind)) return;
    for (const button of root.querySelectorAll('[data-asset-id], [data-id]')) {
      const id = button.dataset.assetId ?? button.dataset.id;
      if (valid(id) && !button.querySelector('[data-model-key]')) button.append(badgeFor(kind, id));
    }
  }

  function switcher(active, onChange, picker = false) {
    const group = document.createElement('div');
    group.className = 'model-switch';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', picker ? 'Graphic picker mode' : 'Graphic view');
    const choices = picker ? ['2D · Select', '3D · Models'] : ['2D artwork', '3D model'];
    const paths = [
      'M3 4H21V20H3ZM3 17L9 11L13 15L16 12L21 17M15 8H16V9H15Z',
      'M12 2L21 7V17L12 22L3 17V7ZM3 7L12 12L21 7M12 12V22',
    ];
    const buttons = choices.map((name, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="${paths[index]}"/></svg>${name}`;
      button.dataset.dimension = index ? '3d' : '2d';
      button.setAttribute('aria-pressed', String(index === active));
      button.onclick = () => {
        if (active === index || onChange(index) !== true) return;
        active = index;
        buttons.forEach((item, i) => item.setAttribute('aria-pressed', String(i === active)));
      };
      button.onkeydown = (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        buttons[1 - index].focus();
      };
      group.append(button);
      return button;
    });
    return group;
  }

  function open(kind, id, name) {
    if (!accepts(kind) || !valid(id) || document.querySelector('.model-overlay')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'model-overlay';
    dialog.setAttribute('aria-label', '3D model editor');
    const toolbar = document.createElement('div');
    toolbar.className = 'model-toolbar';
    const frame = document.createElement('iframe');
    const params = new URLSearchParams({ kind: families.get(kind), id: String(id), embedded: '1' });
    frame.src = '/model-studio?' + params;
    frame.title = '3D Studio for ' + hex(id);
    const title = document.createElement('strong');
    title.textContent =
      name || { art: 'Item / static', body: 'Mobile body', multi: 'Multi / house' }[params.get('kind')];
    const code = document.createElement('code');
    code.textContent = hex(id);
    const back = document.createElement('button');
    back.type = 'button';
    back.title = 'Back to the library (Esc)';
    back.setAttribute('aria-label', back.title);
    back.className = 'model-back';
    back.textContent = '×';
    const close = () => {
      if (!dialog.open || !frame.dispatchEvent(new Event('model-exit', { cancelable: true }))) return;
      dialog.close();
      dialog.remove();
    };
    dialog.oncancel = (event) => {
      event.preventDefault();
      close();
    };
    back.onclick = close;
    frame.addEventListener('model-close', close);
    frame.addEventListener('model-published', refresh);
    toolbar.append(switcher(1, close), title, code, back);
    dialog.append(toolbar, frame);
    document.body.append(dialog);
    dialog.showModal();
  }
  function detail(container, kind, entry) {
    if (!accepts(kind) || !valid(entry.id)) return;
    const bar = document.createElement('div');
    bar.className = 'model-toolbar';
    const name = entry.value?.name;
    const code = document.createElement('code');
    code.textContent = hex(entry.id);
    bar.append(
      switcher(0, () => open(kind, entry.id, name)),
      code,
      badgeFor(kind, entry.id, true),
    );
    container.querySelector('.detail-head')?.after(bar);
  }
  function picker(root, kind) {
    if (!accepts(kind)) return;
    const toolbar = document.createElement('div');
    toolbar.className = 'model-toolbar';
    const info = document.createElement('span');
    info.textContent = 'Choose a graphic for this record.';
    info.setAttribute('role', 'status');
    toolbar.append(
      switcher(
        0,
        (index) => {
          root.classList.toggle('model-picker', !!index);
          info.textContent = index
            ? 'Open a 3D model. Your record stays unchanged.'
            : 'Choose a graphic for this record.';
          return true;
        },
        true,
      ),
      info,
    );
    root.querySelector('.asset-picker-head').after(toolbar);
  }
  function quickAction(picker) {
    const kind = picker.dataset.visualPicker;
    const field = picker.closest('.visual-field');
    const input = field?.querySelector('input');
    if (!accepts(kind) || !valid(input?.value) || field.querySelector('.model-quick')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'model-quick';
    button.title = 'Open 3D model for ' + hex(input.value);
    button.setAttribute('aria-label', button.title);
    button.textContent = '3D';
    button.onclick = () => open(kind, input.value);
    field.append(button);
  }
  window.ModelLibrary = { init, detail, badges, picker, quickAction, open };
})();
