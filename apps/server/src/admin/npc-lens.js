// Both the world editor and the rehearsal map use the same read model.
export function describeResident(npc, esc) {
  const items = npc.equipment
    .map((i) => esc(i.name || '0x' + i.id.toString(16)) + ' · layer ' + i.layer)
    .join(', ');
  const history = npc.history
    .slice()
    .reverse()
    .map(
      (e) =>
        `<div>${esc(new Date(e.at).toLocaleTimeString())} · ${esc(e.behavior)} · ${e.x}, ${e.y} · ${e.hp} HP ${e.target ? ' → #' + e.target : ''}</div>`,
    )
    .join('');
  return `<article><b>${esc(npc.name)} · #${npc.serial}</b> · ${npc.x}, ${npc.y}<br>${npc.hp}/${npc.hpMax} HP · ${npc.mana ?? 0} mana · ${npc.stam ?? 0} stamina
  <br>${esc(npc.behavior ?? 'Idle')} · ${esc(npc.status ?? 'waiting')} · ${npc.ticks ?? 0} ticks · ${Number(npc.ms ?? 0).toFixed(2)} ms
  ${npc.target ? ' · target ' + esc(npc.target) : ''}<br>${esc(npc.script ?? 'No script binding')}${npc.lastError ? '<br>' + esc(String(npc.lastError)) : ''}
  <details><summary>Equipment &amp; recent activity</summary><p>${items || 'No visible equipment'}</p>${history || 'No activity captured yet'}</details></article>`;
}
const escapeText = (text) => {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
};
export async function inspectOnMap(api, resident, ed) {
  document.getElementById('npc-lens')?.remove();
  const pane = document.createElement('section');
  pane.id = 'npc-lens';
  pane.style.cssText =
    'position:fixed;right:16px;top:80px;z-index:2000;width:min(365px,94vw);max-height:70vh;overflow:auto;line-height:1.55;border:1px solid #a68c5e;border-radius:12px;padding:18px;background:#102028f7;color:#e3edec;box-shadow:0 12px 30px #0007';
  document.body.append(pane);
  const serial = resident.serial;
  const close = () => {
    pane.remove();
    ed.inspectPath = [];
    ed.requestRender();
  };
  async function load() {
    pane.innerHTML = '<button data-close style="float:right">Close</button><div>Inspecting resident…</div>';
    pane.querySelector('button').onclick = close;
    try {
      const { npc, route, life, error, local } = await api('GET', '/api/gm-land/life?serial=' + serial);
      if (!pane.isConnected) return;
      if (error || !npc) throw Error(error || 'Resident has left the area.');
      ed.inspectPath = route?.points ?? [];
      ed.requestRender();
      pane.lastChild.innerHTML =
        describeResident(npc, escapeText) +
        (life
          ? `<p>${escapeText(life.activity)} · ${escapeText(life.reason)}<br>Destination ${life.destination.x}, ${life.destination.y}<br>Next · ${escapeText(life.next)}<br>${escapeText(life.resource)} · ${life.stock}/${life.capacity}</p>`
          : '') +
        `<p>${route?.reachable ? route.steps + ' steps · see the turquoise path' : route ? 'No path within budget' : 'No active destination'}</p>
       <button data-refresh>Refresh</button> <button data-copy>Copy to GM Land</button><p role="status"></p>`;
      pane.querySelector('[data-refresh]').onclick = load;
      if (local) {
        pane.querySelector('[data-copy]').remove();
        return;
      }
      pane.querySelector('[data-copy]').onclick = async (e) => {
        e.target.disabled = true;
        try {
          const r = await api('POST', '/api/gm-land/control', { action: 'copy-npc', source: serial });
          pane.querySelector('[role=status]').textContent =
            r.error || 'Replica #' + r.id + ' placed in ' + r.zone + (r.behavior ? ' · ' + r.behavior : '.');
        } catch (error) {
          pane.querySelector('[role=status]').textContent = error.message;
        } finally {
          e.target.disabled = false;
        }
      };
    } catch (error) {
      pane.lastChild.textContent = error.message;
    }
  }
  await load();
}
