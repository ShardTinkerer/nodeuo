// The lab and the browser start fresh copies of the same score.
export function lanternWatch() {
  return {
    title: 'The Lantern Watch',
    origin: { map: 1, x: 1482, y: 1766, z: -2 },
    steps: [
      { kind: 'watch', duration: 300 },
      { kind: 'fog', dx: 7, dy: 6, duration: 300 },
      {
        kind: 'herald',
        at: 1,
        text: 'Bring the Amber Tern home. Read [watch and light the north post first.',
      },
    ].map((step) => ({
      at: 0,
      dx: 0,
      dy: 0,
      duration: 1,
      text: '',
      drift: 0,
      when: 'always',
      test: 'defended',
      minimum: 2,
      ...step,
    })),
  };
}
export const travelling = (kind) => ['haunt', 'ferry', 'caravan'].includes(kind);
export function chartMarkup(score) {
  const rows = score.steps;
  let actors = 0,
    objects = 0,
    steps = 0,
    effects = 0;
  for (const r of rows) {
    if (r.kind === 'watch') {
      actors += 3;
      objects += 10;
      steps += 9;
    } else if (travelling(r.kind)) {
      actors += r.kind === 'caravan' ? 2 : 3;
      objects += r.kind === 'caravan' ? 0 : r.kind === 'haunt' ? 8 : 5;
      let a = 0,
        b = 0;
      for (const p of r.path ?? []) {
        steps += Math.abs(p.dx - a) + Math.abs(p.dy - b);
        a = p.dx;
        b = p.dy;
      }
    } else if (['raid', 'guards'].includes(r.kind)) actors += 2;
    else if (r.kind === 'gate') objects++;
    else if (!['herald', 'decision', 'bell', 'open', 'clear', 'outcome'].includes(r.kind)) effects++;
  }
  return `<div class="dir-row" aria-label="Planned workload"><b>Estimate</b> · ${actors} actors · ${objects} props &amp; hulls · ${effects} effects · ${steps} route tiles</div>`;
}
export function chartPath(s) {
  if (s.kind === 'watch')
    return '<g data-signals="" fill="#ffd385" stroke="#13242b"><path d="M94.8 61.7V71.6H105.2" stroke="#ffc765" fill="none"/><circle cx="94.8" cy="61.7" r="3"/><circle cx="94.8" cy="71.6" r="3"/><circle cx="105.2" cy="71.6" r="3"/><path d="M126 93V78L122 83M126 78L130 83" stroke="#6be7dc" stroke-width="2" fill="none"/><text x="131" y="92" font-size="7" stroke="none">Amber Tern</text></g>';
  if (!travelling(s.kind)) return '';
  const list = s.path ?? [],
    points = [{ dx: 0, dy: 0 }, ...list].map((p) => [100 + 2.6 * (s.dx + p.dx), 65 + 1.65 * (s.dy + p.dy)]);
  const lines = points
    .slice(1)
    .map(([x, y]) => `H${x}V${y}`)
    .join('');
  return (
    `<path d="M${points[0].join(' ')}${lines}" stroke="#f4cb82" stroke-width="1.5" stroke-dasharray="3 2" fill="none"/>` +
    points
      .map(
        ([x, y], i) =>
          `<circle cx="${x}" cy="${y}" r="3" fill="${i ? '#eccc88' : '#5eeac5'}" stroke="#15272b"/><text x="${x + 4}" y="${y - 3}" font-size="7" fill="#f3e3b9">${i || 'S'}</text>`,
      )
      .join('')
  );
}
export function courseEditor(s) {
  if (s.kind === 'watch')
    return '<section class="dir-course"><strong>Britain south pier</strong><p>Trammel · 1482, 1766, Z −2. Keep both offsets at zero. Allow at least 45 seconds. The final 30 seconds are reserved for arrival and payment. Players use [watch to light the three posts in order, then collect pay after the ship arrives.</p></section>';
  if (!travelling(s.kind)) return '';
  return `<section class="dir-course"><strong>Chart a route</strong><p>Click the grid to add stops, or edit offsets from the departure tile. Ships sail east/west first. Allow one second per tile, two in storms.</p>
 ${(s.path ?? []).map((p, i) => `<div class="dir-row">${i + 1}<label>East<input type="number" min="-32" max="32" data-point="${i}" data-axis="dx" value="${Number(p.dx)}"></label><label>South<input type="number" min="-32" max="32" data-point="${i}" data-axis="dy" value="${Number(p.dy)}"></label><button data-erase="${i}" aria-label="Delete waypoint ${i + 1}">×</button></div>`).join('')}
 <button data-point-add>+ Waypoint</button></section>`;
}
