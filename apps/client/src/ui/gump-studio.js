// Opt-in local tooling. No admin credentials, game data or cross-origin
// messages are involved. The catalogue still comes from the client host.
export function mountGumpStudio(ui, catalogue) {
  if (new URLSearchParams(globalThis.location?.search ?? '').get('gumpStudio') !== '1') return;
  const panel = document.createElement('details');
  panel.id = 'uo-gump-studio';
  panel.className = 'uo-panel';
  panel.style.cssText = `
    position:fixed;inset:auto 12px 64px auto;transform:none;z-index:10000;
    max-width:min(310px,calc(100vw - 24px));padding:10px 14px;pointer-events:auto;
    border:1px solid #aa8b52;border-radius:4px;background:#102126;color:#d9e8e2;
    font:13px/1.45 "Segoe UI",sans-serif;box-shadow:0 6px 25px #0008;
  `;
  panel.innerHTML = `
    <summary style="cursor:pointer;color:#f5dcab;font-weight:600">Gump Studio</summary>
    <p>Open the local windows you want to edit. Export their layout to import in the admin editor.
    Labels, input values and windows sent by the shard are excluded.</p>
    <button type="button" id="uo-gump-export">Export JSON</button>
    <button type="button" id="uo-gump-reload">Reload catalogue</button>
    <div role="status" style="margin-top:8px">Reload after publishing the catalogue on this client host.</div>
  `;
  for (const event of ['pointerdown', 'mousedown', 'mouseup', 'click', 'keydown', 'keyup', 'wheel']) {
    panel.addEventListener(event, e => e.stopPropagation());
  }
  const status = panel.querySelector('[role=status]');
  panel.querySelector('#uo-gump-export').onclick = () => {
    const records = catalogue.snapshots(ui.gumps);
    if (!records.length) {
      status.textContent = 'Open a local window before exporting.';
      return;
    }
    const file = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.download = 'client-gump-snapshot.json';
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status.textContent = `Exported ${records.length} local windows to ${link.download}.`;
  };
  const reload = panel.querySelector('#uo-gump-reload');
  reload.onclick = async () => {
    reload.disabled = true;
    status.textContent = 'Loading catalogue…';
    try {
      const report = await catalogue.reload(ui.gumps);
      status.textContent = report.ok
        ? `Updated ${report.updated} local windows. Failed updates: ${report.failed}.`
        : 'Could not load the catalogue. The previous version is still active.';
    } finally { reload.disabled = false; }
  };
  document.body.appendChild(panel);
  return () => panel.remove();
}
