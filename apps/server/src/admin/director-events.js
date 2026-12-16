import { chartMarkup, chartPath, courseEditor, travelling, lanternWatch, northernLights } from './director-course.js';
const names = {
  herald: 'Herald',
  bell: 'Bell',
  gate: 'Barricade',
  open: 'Open gates',
  guards: 'Gate watch',
  raid: 'Orc raid',
  rain: 'Rain',
  storm: 'Storm',
  snow: 'Snow',
  fog: 'Fog',
  tracks: 'Tracks',
  rut: 'Cart ruts',
  ash: 'Ash',
  scorch: 'Scorch',
  frost: 'Frost',
  bloom: 'Flowers',
  rubble: 'Rubble',
  clear: 'Clear effects',
  decision: 'Decision',
  outcome: 'District fate',
  haunt: 'Ghost ship',
  ferry: 'Ferry',
  caravan: 'Caravan',
  watch: 'Lantern watch',
  aurora: 'Northern lights',
};
const palette = [
  '#edc07c',
  '#edc07c',
  '#df8c66',
  '#df8c66',
  '#e5ac86',
  '#f88477',
  '#7ac2db',
  '#91adfa',
  '#b5deff',
  '#abbccb',
];
const examples = [
  [
    'Siege of the Moonwell',
    [
      [0, 'bell'],
      [1, 'herald', 0, 0, 1, 'Bar the gates! Raiders on the east road!'],
      [2, 'storm', -9, 1, 65, '', 1],
      [4, 'guards', 1, -3, 45],
      [8, 'gate', 2, 1, 35],
      [12, 'raid', 9, 0, 28],
      [20, 'scorch', 4, 0, 40],
      [36, 'decision'],
      [37, 'outcome'],
      [38, 'open'],
      [46, 'clear'],
      [48, 'herald', 0, 0, 1, 'The watch held! Meet at the market for the fair.', 0, 'win'],
      [48, 'herald', 0, 0, 1, 'The square fell. Rally the builders and use [relief.', 0, 'loss'],
    ],
  ],
  [
    'Lantern fair',
    [
      [0, 'bell'],
      [1, 'herald', 0, 0, 1, 'Welcome to the fair!'],
      [2, 'bloom', 2, 1, 45],
      [6, 'bloom', -3, -2, 40],
      [8, 'rut', -1, 2, 38],
      [10, 'guards', 2, -4, 36],
    ],
  ],
  [
    'The thaw',
    [
      [0, 'snow', -8, 0, 20, '', 1],
      [1, 'frost', 1, 1, 22],
      [22, 'rain', 0, 0, 20],
      [30, 'tracks', 1, 1, 19],
      [38, 'bloom', -3, 1, 21],
    ],
  ],
  [
    'The Pale Meridian',
    [
      [0, 'bell'],
      [0, 'fog', 5, 0, 300],
      [1, 'herald', 0, 0, 1, 'Drop anchor and open [tide to board the ghost ship.'],
      [2, 'haunt', 9, 7, 296],
      [271, 'decision'],
      [272, 'herald', 0, 0, 1, 'Edda and her crew sail home.', 0, 'win'],
      [272, 'herald', 0, 0, 1, 'The fog takes the forgotten.', 0, 'loss'],
    ],
  ],
  [
    'Harbour procession',
    [
      [0, 'bell'],
      [0, 'caravan', 0, 0, 80],
      [5, 'herald', 0, 0, 1, 'Make way for the quartermaster!'],
    ],
  ],
  [lanternWatch().title, lanternWatch],
  [northernLights().title, northernLights],
];
export const preset = (i) => typeof examples[i][1] === 'function' ? examples[i][1]() : ({
  title: examples[i][0],
  origin:
    i === 3
      ? { map: 1, x: 3076, y: 800, z: -5 }
      : i === 4
        ? { map: 1, x: 1485, y: 1756, z: -2 }
        : { map: 1, x: 5760, y: 1152, z: 0 },
  steps: examples[i][1].map(
    ([at, kind, dx = 0, dy = 0, duration = 1, text = '', drift = 0, when = 'always']) => ({
      when,
      test: i === 3 ? 'freed' : 'defended',
      ...(kind === 'haunt'
        ? { path: [{ dx: 0, dy: -7 }] }
        : kind === 'caravan'
          ? {
              path: [
                { dx: 0, dy: 4 },
                { dx: 6, dy: 4 },
                { dx: 0, dy: 0 },
              ],
            }
          : {}),
      minimum: 2,
      at,
      kind,
      dx,
      dy,
      duration,
      text,
      drift,
    }),
  ),
});
const color = (k) => palette[Object.keys(names).indexOf(k)] || '#7ed3a0';
const instant = (k) => ['herald', 'bell', 'open', 'clear', 'decision', 'outcome'].includes(k);
const length = (s) => (instant(s.kind) ? 1 : s.duration);
const fronts = ['storm', 'snow', 'rain', 'fog'];
const drafts = 'nodeuo.director.events.v1';
export async function eventEditor({ host, esc, call, handle, notify, signal, setDirty, download }) {
  let plan = preset(0),
    selected = 0,
    t = 0,
    span,
    timer,
    rev = 0,
    running;
  const $ = (s) => host.querySelector(s);
  host.innerHTML = `<div class="dir-box score">
    <div class="dir-row"><h2>World events</h2><span class="dir-spacer"></span>
    <select aria-label="Template" data-template>${examples.map(([n], i) => `<option value="${i}">${n}</option>`).join('')}</select>
    <button data-load>Use template</button><button data-save>Save draft</button><button data-read>Load draft</button><button data-export>Export</button><button data-import>Import</button><input data-file type="file" accept=".json,application/json" hidden></div>
    <p>Drag cues along the score or enter exact seconds. The diagram shows tile offsets from the event origin. Gate watch posts sentries. Raids release two orcs. Occupied or private sites can interrupt the show.</p>
    <div class="score-grid"><div>
    <div data-origin></div><div class="dir-row" data-conditions></div><div data-cost></div>
    <div class="dir-row"><button data-run>Play preview</button><output data-clock></output><input aria-label="Preview time" data-time type="range" min="0" value="0"></div>
    <div data-fork></div><div data-tracks></div><div class="dir-row"><button data-add>+ Add cue</button><button data-check>Validate</button></div>
    </div><aside><div data-plot></div><p data-now></p><div data-cue></div></aside></div>
    <div class="dir-row dir-action"><select aria-label="Destination" data-target><option value="lab">GM Land</option><option value="main">Main shard</option></select>
    <button data-start>Start rehearsal</button><button data-stop>Stop &amp; clear</button><button data-refresh>Read status</button><strong data-progress></strong></div>
    <p>Start GM Land in the laboratory first. Stop removes this event’s remaining objects and effects. Live combat, deaths and player actions persist.</p><p data-status role="status"></p></div>`;
  const req = (op, extra = {}) =>
    call('POST', '/api/gm-land/direction', { target: $('[data-target]').value, op, ...extra });
  const field = (k, name, v, type = 'number') =>
    `<label>${name}<input data-key="${k}" type="${type}" value="${esc(String(v))}"></label>`;
  let path = 'win';
  const tests = {
    defended: 'All active raiders defeated',
    crowd: 'Gather players',
    night: 'After dusk',
    weather: 'Storm or fog',
    freed: 'Crew released',
  };
  const select = (key, label, value, options) =>
    `<label>${label}<select data-key="${key}">${Object.entries(options)
      .map(([v, n]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${n}</option>`)
      .join('')}</select></label>`;
  function branching(s) {
    if (s.kind === 'decision')
      return (
        select('test', 'Check', s.test ?? 'defended', tests) +
        (s.test === 'crowd' ? field('minimum', 'Players within 18 tiles', s.minimum ?? 2) : '') +
        '<p>Sets the path until the next decision. Test defence before the raid expires.</p>'
      );
    return (
      select('when', 'Play on', s.when ?? 'always', { always: 'Both paths', win: 'Yes', loss: 'No' }) +
      (s.kind === 'outcome'
        ? '<p>Yes starts a market holiday. No starts an occupation followed by repairs. The district outlives the score.</p>'
        : '')
    );
  }
  function preview() {
    t = Math.min(t, span);
    $('[data-time]').max = span;
    $('[data-time]').value = t;
    $('[data-clock]').textContent = `${t}s / ${span}s`;
    const active = [];
    for (const s of [...plan.steps].sort((a, b) => a.at - b.at)) {
      if (s.at > t) break;
      if (s.when && s.when !== 'always' && s.when !== path) continue;
      if (s.kind === 'open' || s.kind === 'clear') {
        for (let i = active.length - 1; i >= 0; i--)
          if (
            s.kind === 'open'
              ? active[i].kind === 'gate'
              : !['guards', 'raid', 'gate'].includes(active[i].kind)
          )
            active.splice(i, 1);
      } else if (t < s.at + length(s)) active.push(s);
    }
    $('[data-cost]').innerHTML = chartMarkup(plan);
    const marks = active
      .map((s) => {
        const weather = fronts.includes(s.kind);
        const x = 100 + 2.6 * (s.dx + (weather ? (s.drift || 0) * (t - s.at) : 0)),
          y = 65 + 1.65 * s.dy;
        return `<circle cx="${x}" cy="${y}" r="${weather ? 96 : 5}" fill="${color(s.kind)}" opacity="${weather ? 0.3 : 0.94}"><title>${names[s.kind]}</title></circle>`;
      })
      .join('');
    $('[data-plot]').innerHTML =
      `<svg viewBox="0 0 200 130" aria-label="Cue positions"><defs><pattern id="grid-event" width="13" height="8.25" x="100" y="65" patternUnits="userSpaceOnUse"><path d="M0 8.25V0H13" stroke="#394a54" stroke-width=".7" fill="none"/></pattern></defs><rect width="200" height="130" fill="url(#grid-event)"/><path d="M92 65H108M100 57V73" stroke="#ffe0a2"/>${marks}${chartPath(plan.steps[selected])}</svg>`;
    $('[data-now]').textContent =
      active.map((s) => (s.kind === 'herald' ? s.text : names[s.kind])).join(' · ') || 'No active cues';
    $('[data-tracks]').style.setProperty('--pos', (t / span) * 100 + '%');
  }
  function bars() {
    span = Math.max(60, ...plan.steps.map((s) => s.at + length(s) + 3));
    const d = plan.steps.find((s) => s.kind === 'decision');
    $('[data-fork]').innerHTML = d
      ? `<span>Preview · ${tests[d.test ?? 'defended']}</span>
    <svg viewBox="0 0 42 46" aria-hidden="true"><path d="M0 23 H12 C24 23 19 9 39 9 M12 23 C24 23 19 37 39 37" stroke="#719698" stroke-width="2" fill="none"/></svg>
    <div>${['win', 'loss'].map((b) => `<button data-path="${b}" aria-pressed="${path === b}">${b === 'win' ? 'Yes' : 'No'} · ${plan.steps.filter((s) => s.when === b).length} exclusive</button>`).join('')}</div>`
      : '';
    $('[data-tracks]').innerHTML = plan.steps
      .map(
        (s, i) =>
          `<div data-track="${i}" data-branch="${s.when || 'always'}" class="${s.when && s.when !== 'always' && s.when !== path ? 'dir-inactive' : ''}"><button data-select="${i}" aria-pressed="${i === selected}">${s.when === 'win' ? 'Y · ' : s.when === 'loss' ? 'N · ' : ''}${names[s.kind]} · ${s.at}s</button><div class="lane"><i style="left:${(100 * s.at) / span}%;width:${(100 * length(s)) / span}%;background:${color(s.kind)}"></i></div></div>`,
      )
      .join('');
    preview();
  }
  function render() {
    const s = plan.steps[selected];
    $('[data-origin]').innerHTML =
      field('title', 'Event', plan.title, 'text') +
      ['map', 'x', 'y', 'z'].map((k) => field(k, k.toUpperCase(), plan.origin[k])).join('');
    $('[data-conditions]').innerHTML =
      select('requires', 'Start when', plan.requires ?? 'always', {
        always: 'On request',
        night: 'After dusk',
        weather: 'Storm or fog',
        crowd: 'Gather players',
      }) +
      (plan.requires === 'crowd' ? field('minimumPlayers', 'Within 18 tiles', plan.minimumPlayers ?? 1) : '');
    $('[data-cue]').innerHTML = `<select aria-label="Cue" data-kind>${Object.entries(names)
      .map(([k, n]) => `<option value="${k}" ${s.kind === k ? 'selected' : ''}>${n}</option>`)
      .join(
        '',
      )}</select><div class="score-fields">${field('at', 'Start (s)', s.at)}${instant(s.kind) ? '' : field('duration', 'Duration (s)', s.duration)}${field('dx', 'East', s.dx)}${field('dy', 'South', s.dy)}${fronts.includes(s.kind) ? field('drift', 'Drift E (tiles/s)', s.drift || 0) : ''}</div>${s.kind === 'herald' ? field('text', 'Message', s.text, 'text') : ''}${branching(s)}${courseEditor(s)}<button data-remove ${plan.steps.length === 1 ? 'disabled' : ''}>Remove cue</button>`;
    bars();
  }
  function dirty() {
    setDirty(true);
    rev++;
  }
  function pause() {
    clearInterval(timer);
    timer = null;
    $('[data-run]').textContent = 'Play preview';
  }
  function replace(data) {
    pause();
    plan = data;
    selected = 0;
    t = 0;
    render();
  }
  $('[data-run]').onclick = () => {
    if (timer) return pause();
    if (t >= span) t = 0;
    $('[data-run]').textContent = 'Pause';
    timer = setInterval(() => {
      t++;
      preview();
      if (t >= span) pause();
    }, 1000);
  };
  $('[data-time]').oninput = (e) => {
    t = +e.target.value;
    preview();
  };
  $('[data-tracks]').onclick = (e) => {
    if (!e.target.matches('[data-select]')) return;
    selected = +e.target.dataset.select;
    t = plan.steps[selected].at;
    render();
  };
  const tracks = $('[data-tracks]');
  tracks.onpointerdown = (e) => {
    const lane = e.target.closest('.lane');
    if (!lane) return;
    const rect = lane.getBoundingClientRect(),
      width = span;
    selected = +lane.parentNode.dataset.track;
    tracks.setPointerCapture(e.pointerId);
    pause();
    tracks.onpointermove = (ev) => {
      t = Math.max(0, Math.min(900, Math.round(((ev.clientX - rect.left) / rect.width) * width)));
      plan.steps[selected].at = t;
      dirty();
      render();
    };
    tracks.onpointermove(e);
  };
  tracks.onlostpointercapture = () => {
    tracks.onpointermove = null;
  };
  $('[data-fork]').onclick = (e) => {
    if (e.target.dataset.path) {
      path = e.target.dataset.path;
      bars();
    }
  };
  host.onchange = (e) => {
    if (e.target.matches('[data-point]')) {
      const { point, axis } = e.target.dataset;
      plan.steps[selected].path[Number(point)][axis] = Number(e.target.value);
      dirty();
      bars();
      return;
    }
    const key = e.target.dataset.key;
    if (key) {
      const o = ['title', 'requires', 'minimumPlayers'].includes(key)
        ? plan
        : e.target.closest('[data-origin]')
          ? plan.origin
          : plan.steps[selected];
      o[key] = e.target.type === 'number' ? Number(e.target.value) : e.target.value;
      dirty();
      if (key === 'test' || key === 'requires') render();
      else bars();
    } else if (e.target.matches('[data-kind]')) {
      const s = plan.steps[selected];
      s.kind = e.target.value;
      if (travelling(s.kind)) s.path ??= [{ dx: 0, dy: -4 }];
      else delete s.path;
      if (s.kind === 'decision') {
        s.when = 'always';
        s.test ??= 'defended';
        s.minimum ??= 2;
      }
      if(s.kind==='aurora'&&s.duration<60)s.duration=420;
      if (!instant(s.kind) && s.duration === 1) s.duration = 20;
      dirty();
      render();
    }
  };
  function addPoint(dx, dy) {
    const s = plan.steps[selected];
    if (!travelling(s.kind)) return;
    if (s.path.length >= 12 || Math.abs(dx) > 32 || Math.abs(dy) > 32)
      return notify('Use at most 12 stops within 32 tiles of departure.', true);
    s.path.push({ dx, dy });
    dirty();
    render();
  }
  $('[data-plot]').onclick = (e) => {
    const s = plan.steps[selected],
      svg = e.target.closest('svg');
    if (!svg || !travelling(s.kind)) return;
    const p = new window.DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    addPoint(Math.round((p.x - 100) / 2.6) - s.dx, Math.round((p.y - 65) / 1.65) - s.dy);
  };
  $('[data-cue]').onclick = (e) => {
    if (e.target.matches('[data-point-add]')) return addPoint(0, 0);
    if (e.target.matches('[data-erase]')) {
      plan.steps[selected].path.splice(Number(e.target.dataset.erase), 1);
      dirty();
      render();
      return;
    }
    if (e.target.matches('[data-remove]') && plan.steps.length > 1) {
      plan.steps.splice(selected, 1);
      selected = Math.max(0, selected - 1);
      dirty();
      render();
    }
  };
  $('[data-add]').onclick = () => {
    if (plan.steps.length >= 40) return notify('Use at most 40 cues.', true);
    selected =
      plan.steps.push({ at: Math.min(900, t), kind: 'bell', dx: 0, dy: 0, duration: 1, text: '' }) - 1;
    dirty();
    render();
  };
  $('[data-load]').onclick = () => {
    replace(preset(+$('[data-template]').value));
    dirty();
  };
  $('[data-read]').onclick = handle(async () => {
    const raw = localStorage.getItem(drafts);
    if (!raw) throw Error('No draft in this browser.');
    replace((await req('preview', { plan: JSON.parse(raw) })).plan);
    setDirty(false);
  });
  $('[data-save]').onclick = handle(async () => {
    const r = rev,
      checked = await req('preview', { plan });
    localStorage.setItem(drafts, JSON.stringify(checked.plan));
    if (r === rev) setDirty(false);
    notify('Draft saved in this browser.');
  });
  $('[data-import]').onclick = () => $('[data-file]').click();
  $('[data-file]').onchange = handle(async () => {
    const input = $('[data-file]'),
      file = input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 65536) throw Error('Use an event file under 64 KiB.');
    const r = rev,
      checked = await req('preview', { plan: JSON.parse(await file.text()) });
    if (rev !== r) throw Error('The score changed during import.');
    replace(checked.plan);
    dirty();
    notify('Score imported. Review it before starting.');
  });
  $('[data-export]').onclick = () => download('world-event.json', plan);
  $('[data-check]').onclick = handle(async () => {
    const { plan: p } = await req('preview', { plan });
    notify(`Valid score · ${p.steps.length} cues · ${p.length}s. Tile occupancy is checked during playback.`);
  });
  let seq = 0,
    poll;
  async function send(op) {
    const live = $('[data-target]').value === 'main';
    const extra = op === 'start' ? { plan } : {};
    if (op === 'start' && live) {
      const p = plan.origin;
      extra.confirm = window.prompt(
        `${plan.title} · map ${p.map}, ${p.x}, ${p.y}, ${p.z}. Type RUN LIVE to affect real players.`,
      );
      if (extra.confirm !== 'RUN LIVE') return;
    }
    const n = ++seq;
    clearTimeout(poll);
    const r = await req(op, extra);
    if (n !== seq) return;
    running = r.active;
    $('[data-progress]').textContent = running
      ? `${r.title} · ${r.index}/${r.total} · ${r.seconds}/${r.length}s`
      : r.last
        ? `${r.last.title} · ${r.last.reason}`
        : 'Idle';
    const result = running ? r : r.last;
    if(r.aurora)$('[data-progress]').textContent+=' · '+r.aurora.phase+'/3 phrases · '+r.aurora.performers+' performers';
    if (r.watch) $('[data-progress]').textContent += ' · ' + r.watch.lit + '/3 lights · ' + r.watch.phase;
    if (result?.branch)
      $('[data-progress]').textContent +=
        ' · ' + (result.branch === 'win' ? 'Yes' : 'No') + ' · ' + result.skipped + ' skipped';
    if (running)
      poll = setTimeout(
        handle(() => send('status')),
        2000,
      );
  }
  $('[data-target]').onchange = (e) => {
    seq++;
    clearTimeout(poll);
    $('[data-progress]').textContent = '';
    $('[data-start]').textContent = e.target.value === 'lab' ? 'Start rehearsal' : 'Start live…';
  };
  for (const [b, op] of [
    ['start', 'start'],
    ['stop', 'stop'],
    ['refresh', 'status'],
  ])
    $('[data-' + b + ']').onclick = handle(() => send(op));
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer);
      clearTimeout(poll);
      host.onchange = null;
    },
    { once: true },
  );
  render();
}
