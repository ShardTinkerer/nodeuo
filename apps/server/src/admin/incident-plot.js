const series = [
  ['tick', 'Simulation', '#f1c47b'],
  ['lag', 'Loop drift', '#ff7e70'],
  ['gc', 'GC pause', '#cca6ff'],
  ['frame', 'Client frame', '#73ddc6'],
  ['update', 'Update', '#54b1ff'],
  ['draw', 'Draw', '#a6ca70'],
  ['rtt', 'Round trip', '#87b8ff'],
];
const count = (n, term) => n + ' ' + term + (n === 1 ? '' : 's');
const timestamp = (at) => new Date(at * 1000).toLocaleTimeString();
export function showIncidentPlot(root, report, esc) {
  if (!report) return;
  const area = root.querySelector('[data-area]')?.value;
  const selected = Number(root.querySelector('select')?.value);
  const clip = report.clips.find((c) => c.at === selected);
  const rows = clip?.rows ?? report.rows;
  const peak = Math.max(50, ...rows.flatMap((r) => series.map(([k]) => r[k] ?? 0)));
  const x = (i) => (i * 595) / (rows.length - 1);
  const lines = series
    .map(
      ([key, , c]) =>
        `<polyline fill="none" stroke="${c}" stroke-width="2" points="${rows.map((r, i) => x(i) + ',' + (106 - ((r[key] || 0) * 96) / peak)).join(' ')}"/>`,
    )
    .join('');
  const columns = rows
    .map((r, i) => {
      const tip = [
        timestamp(r.at),
        r.system,
        r.view,
        ...series.map(([key, label]) => label + ' ' + (r[key] ?? '–') + ' ms'),
        'Queue ' + (r.backlog ?? 0) + ' B',
      ]
        .filter(Boolean)
        .join(' · ');
      return `<rect x="${x(i) - 5}" y="0" height="110" width="${595 / rows.length}" fill="#ffffff01"><title>${esc(tip)}</title></rect>`;
    })
    .join('');
  const hot = report.hot;
  const first = hot[0];
  const nearby = first
    ? hot.filter(
        (p) => p.map === first.map && Math.abs(first.x - p.x) <= 160 && Math.abs(first.y - p.y) <= 96,
      )
    : [];
  const cells = nearby
    .map(
      (p) =>
        `<rect x="${((p.x - first.x) / 32) * 20 + 100}" y="${((p.y - first.y) / 32) * 20 + 60}" width="19" height="19" rx="2" fill="#ffb962" opacity="${0.23 + (0.77 * p.value) / first.value}"><title>${p.x}, ${p.y} · ${p.value} weighted changes</title></rect>`,
    )
    .join('');
  root.innerHTML = `<div><div class="pl-line"><strong>Incident timeline</strong>
    <select aria-label="Inspect a captured incident"><option value="0">Last 60 seconds</option>
    ${report.clips.map((c) => `<option value="${c.at}" ${clip === c ? 'selected' : ''}>${timestamp(c.at)} · ${esc(c.cause)}</option>`).join('')}</select></div>
    <svg viewBox="0 0 595 112" preserveAspectRatio="none" role="img" aria-label="Peak duration per second"><path stroke="#30434a" d="M0 10H595M0 58H595M0 106H595"/>${lines}${columns}</svg>
    <div class="pl-line">${series.map(([k, n, c]) => `<span style="color:${c}">${n} ${Math.max(...rows.map((r) => r[k] || 0)).toFixed(1)} ms</span>`).join('')}</div>
    <small>Peak queue ${Math.ceil(Math.max(...rows.map((r) => r.backlog || 0)) / 1024)} KiB · ${count(rows.filter((r) => r.frame).length, 'second')} with shared client stalls. Peaks may have different causes.</small></div>
    <div><strong>World changes · live</strong>${
      first
        ? `<svg viewBox="0 0 220 140" aria-label="Activity near busiest sector"><defs><pattern id="cells32" patternUnits="userSpaceOnUse" width="20" height="20"><rect width="19" height="19" rx="2" fill="#20343b"/></pattern></defs><rect width="220" height="140" fill="url(#cells32)"/>${cells}</svg>
    <small>Map ${first.map} · ${first.x}, ${first.y} · 32 tiles per cell</small>`
        : '<p>Waiting for changes in a mapped sector.</p>'
    }</div><div data-costs></div>`;
  renderHistory(root, report, clip, rows, esc, area);
  root.querySelector('select').onchange = () => showIncidentPlot(root, report, esc);
}

const locationName = (p) => (p ? 'Map ' + p.map + ' · ' + p.x + ', ' + p.y : 'No mapped changes');
const fmt = (n) => Number(n.toFixed(2));
export function summarizeWindow(rows) {
  const ranked = new Map();
  let region,
    changes = 0,
    peak = 0,
    calls = 0,
    aiCalls = 0,
    saves = 0,
    failed = 0,
    longest = null;
  for (const r of rows) {
    if (r.busiest > peak) {
      peak = r.busiest;
      region = r.region;
    }
    changes += r.changes ?? 0;
    const c = r.costs;
    if (!c) continue;
    calls += c.calls;
    aiCalls += c.aiCalls;
    saves += c.saves;
    failed += c.failed;
    if (c.longest?.ms > (longest?.ms ?? 0)) longest = c.longest;
    for (const entry of c.top) {
      const job = ranked.get(entry.name) ?? { name: entry.name, calls: 0, ms: 0 };
      job.calls += entry.calls;
      job.ms += entry.ms;
      ranked.set(job.name, job);
    }
  }
  const top = [...ranked.values()].sort((a, b) => b.ms - a.ms).slice(0, 5);
  return { calls, aiCalls, saves, failed, changes, region, peak, longest, top };
}

function bars(title, rows, values, unit, color) {
  const high = Math.max(0, ...values),
    step = 240 / rows.length;
  return `<div class="pl-history"><strong>${title}</strong><span>${fmt(high)} ${unit} peak</span>
    <svg viewBox="0 0 240 52" role="img" aria-label="${title}">
      <path d="M0 50H240M0 26H240" stroke="#30434a"/>
      ${values
        .map((v, i) => {
          const h = v ? Math.max(1, (46 * v) / high) : 0;
          return `<rect x="${step * i}" width="${step - 0.8}" y="${50 - h}" height="${h}" fill="${color}"><title>${timestamp(rows[i].at)} · ${fmt(v)} ${unit}</title></rect>`;
        })
        .join('')}
    </svg></div>`;
}
function renderHistory(root, report, clip, rows, esc, selection) {
  const summary = summarizeWindow(rows);
  const marker = rows.find((r) => r.at === clip?.at);
  const selected = clip ? null : report.regions?.find((p) => locationName(p) === selection);
  const breakdown = marker
    ? [
        timestamp(marker.at),
        clip.cause,
        marker.system && marker.system + ' ' + marker.tick + ' ms',
        marker.gc && 'GC ' + marker.gc + ' ms',
        marker.lag && 'loop drift ' + marker.lag + ' ms',
        marker.frame && marker.view + ' frame ' + marker.frame + ' ms',
        marker.costs?.top[0] && marker.costs.top[0].name + ' ' + marker.costs.top[0].ms + ' ms',
        marker.costs?.save && 'saves ' + marker.costs.save + ' ms',
        marker.region && locationName(marker.region) + ' · ' + count(marker.busiest, 'change'),
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Live overview · last 60 seconds';
  const regionOptions =
    !clip && report.regions?.length
      ? `<select aria-label="Area history" data-area>
    <option value="">All mapped changes</option>
    ${report.regions.map((r) => `<option ${r === selected ? 'selected' : ''}>${locationName(r)}</option>`).join('')}
    </select>`
      : '';
  const track = (key, name, color) =>
    bars(
      name,
      rows,
      rows.map((r) => r.costs?.[key] ?? 0),
      'ms',
      color,
    );
  const host = root.querySelector('[data-costs]');
  host.innerHTML = `<div class="pl-line"><strong>${clip ? 'Incident summary' : 'Activity history'}</strong>
      ${regionOptions}<button type="button" data-export-costs>Download report</button></div>
    <p data-incident-summary>${esc(breakdown)}</p>
    <div class="pl-histories">
      ${bars(selected ? 'Selected area' : 'World changes', rows, selected?.counts ?? rows.map((r) => r.changes ?? 0), 'updates', '#e7be78')}
      ${track('ai', 'AI time', '#72d9c0')}
      ${track('scripts', 'Script time', '#94b6ff')}
      ${track('save', 'World saves', '#caa4fb')}
      ${track('wal', 'Latest WAL flush', '#eba286')}
    </div>
    <small>${summary.region ? count(summary.changes, 'mapped change') + ' · busiest second ' + summary.peak + ' in ' + locationName(summary.region) : 'No mapped changes'}. ${count(summary.aiCalls, 'AI tick')} · ${count(summary.calls, 'script call')} · ${count(summary.saves, 'completed save')} · ${summary.failed} failed. Timings are server-wide per sample. Wall time for saves includes worker time.</small>
    <div class="pl-pairs">${summary.top.map((r) => `<span style="overflow-wrap:anywhere">${esc(r.name)}</span><b>${fmt(r.ms)} ms · ${count(r.calls, 'call')}</b>`).join('') || '<span>Waiting for script costs…</span>'}</div>
    <small>Top four callbacks per sample, grouped by name. ${summary.longest ? 'Longest slow call · ' + esc(summary.longest.name) + ' · ' + summary.longest.ms + ' ms.' : 'No slow callback recorded.'} Events in the same interval may have independent causes.</small>`;
  const selector = host.querySelector('[data-area]');
  if (selector) selector.onchange = () => renderHistory(root, report, clip, rows, esc, selector.value);
  host.querySelector('[data-export-costs]').onclick = () => {
    const a = document.createElement('a');
    a.download = 'shard-window-' + rows.at(-1).at + '.json';
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ at: clip?.at, trigger: clip?.cause, summary, rows, selected }, null, 2)], {
        type: 'application/json',
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
}
