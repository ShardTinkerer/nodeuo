const series = [
  ['tick', 'Simulation', '#f1c47b'],
  ['lag', 'Loop drift', '#ff7e70'],
  ['gc', 'GC pause', '#cca6ff'],
  ['frame', 'Client frame', '#73ddc6'],
  ['update', 'Update', '#54b1ff'],
  ['draw', 'Draw', '#a6ca70'],
  ['rtt', 'Round trip', '#87b8ff'],
];
const timestamp = (at) => new Date(at * 1000).toLocaleTimeString();
export function showIncidentPlot(root, report, esc) {
  if (!report) return;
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
    <svg viewBox="0 0 595 112" role="img" aria-label="Peak duration per second"><path stroke="#30434a" d="M0 10H595M0 58H595M0 106H595"/>${lines}${columns}</svg>
    <div class="pl-line">${series.map(([k, n, c]) => `<span style="color:${c}">${n} ${Math.max(...rows.map((r) => r[k] || 0)).toFixed(1)} ms</span>`).join('')}</div>
    <small>Peak queue ${Math.ceil(Math.max(...rows.map((r) => r.backlog || 0)) / 1024)} KiB · ${rows.filter((r) => r.frame).length} seconds with shared client stalls. Peaks may have different causes.</small></div>
    <div><strong>World changes · live</strong>${
      first
        ? `<svg viewBox="0 0 220 140" aria-label="Activity near busiest sector"><defs><pattern id="cells32" patternUnits="userSpaceOnUse" width="20" height="20"><rect width="19" height="19" rx="2" fill="#20343b"/></pattern></defs><rect width="220" height="140" fill="url(#cells32)"/>${cells}</svg>
    <small>Map ${first.map} · ${first.x}, ${first.y} · 32 tiles per cell</small>`
        : '<p>Waiting for changes in a mapped sector.</p>'
    }</div>`;
  root.querySelector('select').onchange = () => showIncidentPlot(root, report, esc);
}
