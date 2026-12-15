// The editor stores only scenarios and aggregates, never passwords, player
// names, coordinates from the main world or an executable script.
const example = {
  seed: 314,
  walls: [59, 76, 93, 195, 212, 229],
  groups: [
    { side: 0, kind: 'dragon', count: 1 },
    { side: 1, kind: 'evil-mage', count: 2 },
    { side: 1, kind: 'orc', count: 5 },
  ],
};
const key = 'nodeuo:encounters:v1';
export function mountEncounterStudio(root, { api, esc, signal, player }) {
  const find = (k) => root.querySelector('[data-id="' + k + '"]');
  const push = (action, body) => api('POST', '/api/gm-land/control', { action, ...body });
  const button = (id, label, cls = '') =>
    `<button type="button" class="${cls}" data-id="${id}">${label}</button>`;
  root.innerHTML = `<div class="gl-bar"><h2>Encounter Studio</h2><span class="gl-kicker">AI rehearsal · 500 ms per tick</span></div>
 <div class="gl-grid">
 <div class="gl-shell">
 <div class="gl-row"><label>Scene name<input data-id="name" maxlength="40" value="Dragon at the pass"></label>
 <label>Seed<input data-id="seed" type="number" min="0" max="4294967295"></label></div>
 <div class="gl-shell" data-id="groups"></div>
 <div class="gl-buttons">${button('add', '+ Group')}${button('run', 'Run scripts', 'gl-go')}${button('save', 'Save locally')}${button('export', 'Export regression')}</div>
 <div class="gl-row"><label>Saved on this browser<select data-id="scenes"></select></label>${button('load', 'Restore scene')}${button('reset', 'Example')}</div>
 <p>Click the centre columns to set obstacles. Each run imports the saved AI scripts and monster definitions from the test copy. Compare results before and after a script edit. The arena uses simplified movement and team targeting for up to 24 participants.</p>
 <div role="status" data-id="message"></div></div>
 <div class="gl-shell gl-playback"><div class="gl-bar" data-id="teams"></div>
 <svg data-id="board" viewBox="0 0 442 442" style="width:min(100%,440px);margin:auto;cursor:crosshair;border-radius:8px;touch-action:manipulation" role="img" aria-label="Encounter plan"></svg>
 <div class="gl-row">${button('play', 'Play')}<label>Time<input type="range" min="0" max="0" value="0" step="1" data-id="slider"></label><output data-id="time"></output></div></div>
 </div><div class="gl-output" data-id="summary"></div>
 <details><summary>Behaviour trace</summary><div data-id="events" style="max-height:210px;overflow:auto"></div></details>
 <hr><div class="gl-bar"><h3>Spell Studio · house debugger</h3>${button('debug', 'Inspect selected player')}</div>
 <div class="gl-output" data-id="ward">Stand inside the house as the selected character. Inspect it again after changing a signal, time or access.</div>`;
  let scenes = [],
    walls = new Set(),
    current,
    previous,
    timer;
  const note = (s) => (find('message').textContent = s);
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) scenes = saved.slice(0, 20);
  } catch {
    /* No local saves */
  }
  function list() {
    find('scenes').innerHTML = scenes
      .map((s, i) => `<option value="${i}">${esc(String(s.name))}</option>`)
      .join('');
    find('load').disabled = !scenes.length;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    find('play').textContent = 'Play';
  }
  signal.addEventListener('abort', stop, { once: true });
  function group({ side, count, kind }) {
    if (find('groups').children.length >= 6) return note('Maximum six groups.');
    const row = document.createElement('div');
    row.className = 'gl-row';
    row.innerHTML = `<label>Team<select><option value="0">Jade</option><option value="1">Amber</option></select></label>
    <label class="wide">Template<input list="gl-kinds" value="${esc(String(kind))}" maxlength="65"></label>
    <label>Count<input type="number" min="1" max="8"></label><button aria-label="Remove group" type="button">×</button>`;
    row.querySelector('select').value = String(side);
    row.querySelector('input[type=number]').value = count;
    row.querySelector('button').onclick = () => {
      row.remove();
      dirty();
    };
    find('groups').append(row);
  }
  const read = () => ({
    seed: Number(find('seed').value),
    walls: [...walls].sort((a, b) => a - b),
    groups: Array.from(find('groups').children, (row) => ({
      kind: row.querySelector('input').value.trim(),
      side: Number(row.querySelector('select').value),
      count: Number(row.querySelector('input[type=number]').value),
    })),
  });
  function draw() {
    const index = Number(find('slider').value);
    const frame = current?.frames[index];
    const tiles = Array.from(
      { length: 289 },
      (_, i) =>
        `<rect data-cell="${i}" x="${(i % 17) * 26}" y="${Math.floor(i / 17) * 26}" width="25" height="25" rx="3" fill="${walls.has(i) ? '#8b8070' : i % 17 < 5 ? '#123333' : i % 17 > 11 ? '#382d23' : '#11222a'}"/>`,
    ).join('');
    const hpTotals = [0, 0],
      hpLimits = [0, 0];
    const flash = new Set(
      current?.events.filter((e) => e.time === 500 * index && e.type === 'cast').map((e) => e.from),
    );
    const marks =
      frame
        ?.map(([x, y, hp, , target], i) => {
          const actor = current.actors[i];
          hpTotals[actor.team - 1] += Math.max(0, hp);
          hpLimits[actor.team - 1] += actor.hpMax;
          if (hp <= 0) return '';
          const fill = actor.team === 1 ? '#70e1c9' : '#f1bc72';
          const dest = frame[target - 1];
          return `<g pointer-events="none" transform="translate(${13 + x * 26} ${13 + y * 26})">
    ${dest && hp > 0 && dest[2] > 0 ? '<path stroke="' + fill + '" opacity=".35" d="M0 0 L' + (dest[0] - x) * 26 + ' ' + (dest[1] - y) * 26 + '"/>' : ''}
    ${flash.has(i + 1) ? '<circle r="14" fill="none" stroke="#dcbeff" stroke-width="2.5"/>' : ''}
    <circle r="10" fill="${fill}" stroke="#0a1114"/><text fill="#071013" font-weight="700" font-size="12" text-anchor="middle" y="4">${i + 1}</text>
    <path d="M-10 11h20" stroke="#182028" stroke-width="2"/><path d="M-10 11h${(20 * hp) / actor.hpMax}" stroke="${fill}" stroke-width="2"/></g>`;
        })
        .join('') ?? '';
    find('board').innerHTML = tiles + marks;
    find('teams').innerHTML = ['Jade', 'Amber']
      .map(
        (team, i) =>
          `<b style="color:${i ? '#f1bc72' : '#70e1c9'}">${team} ${frame ? hpTotals[i] + ' / ' + hpLimits[i] + ' HP' : ''}</b>`,
      )
      .join('');
    find('time').textContent = (index * 0.5).toFixed(1) + ' s';
    if (frame) {
      find('events').innerHTML = current.events
        .filter((e) => e.time <= index * 500)
        .slice(-60)
        .reverse()
        .map((e) => `<div>${e.time / 1000}s · #${e.from} → #${e.to} · ${esc(e.type)} ${e.n || ''}</div>`)
        .join('');
    }
  }
  function dirty() {
    stop();
    current = null;
    find('summary').replaceChildren();
    find('events').replaceChildren();
    find('slider').max = 0;
    find('slider').value = 0;
    find('play').disabled = find('export').disabled = true;
    draw();
  }
  function load(s) {
    find('seed').value = s.seed;
    walls = new Set(s.walls);
    find('groups').replaceChildren();
    s.groups.forEach(group);
    dirty();
  }
  function baseline(r) {
    return {
      code: r.code,
      digest: r.digest,
      stats: r.stats,
      time: r.time,
      elapsed: r.elapsed,
      input: r.input,
    };
  }
  function save() {
    const name = find('name').value.trim();
    if (!name) return note('Name this scenario.');
    scenes = [
      { name, input: read(), baseline: current ? baseline(current) : null },
      ...scenes.filter((s) => s.name !== name),
    ].slice(0, 20);
    try {
      localStorage.setItem(key, JSON.stringify(scenes));
      list();
      note('Saved · ' + name);
    } catch {
      note('Browser storage is not available.');
    }
  }
  function summary(r) {
    const same = previous && JSON.stringify(r.input) === JSON.stringify(previous.input);
    const fields = (x) => ({ ...x.stats, seconds: x.time / 1000, workerMs: +x.elapsed.toFixed(2) });
    const stats = fields(r),
      prior = same ? fields(previous) : {};
    const delta = (k) =>
      same ? ' (' + (stats[k] - prior[k] > 0 ? '+' : '') + +(stats[k] - prior[k]).toFixed(2) + ')' : '';
    find('summary').innerHTML =
      `<div class="gl-kicker">AI ${esc(r.code)} · ${same ? (r.digest === previous.digest ? 'Identical replay' : 'Outcome changed') : 'First run'}</div>
    <div class="gl-score">${Object.entries(stats)
      .map(
        ([k, v]) =>
          `<span>${{ targetChanges: 'New targets', workerMs: 'Worker ms' }[k] ?? k} <b>${v}${delta(k)}</b></span>`,
      )
      .join('')}</div>
    <small>${Object.entries(r.costs)
      .map(([k, v]) => esc(k) + ' · ' + v.toFixed(3) + ' ms')
      .join(' / ')} · timing is excluded from the outcome hash</small>
    ${r.actors.map((m) => `<div>#${m.serial} · ${esc(m.kind)} · ${esc(m.behavior)} · ${m.hp}/${m.hpMax} HP · ${m.spent} mana used · ${m.damage} damage · ${m.steps} steps</div>`).join('')}`;
  }
  find('run').onclick = async () => {
    const request = read();
    stop();
    find('run').disabled = true;
    note('Running the script copy…');
    try {
      const r = await push('scenario', request);
      if (signal.aborted) return;
      if (r.error) throw Error(r.error);
      if (JSON.stringify(request) !== JSON.stringify(read()))
        return note('The scene changed during the trial. Run again.');
      current = r;
      summary(r);
      previous = baseline(r);
      find('slider').max = r.frames.length - 1;
      find('slider').value = Math.min(8, r.frames.length - 1);
      find('play').disabled = find('export').disabled = false;
      note('Recorded ' + r.frames.length + ' frames · ' + r.digest.slice(0, 12));
      draw();
    } catch (error) {
      note(error.message);
    } finally {
      find('run').disabled = false;
    }
  };
  find('debug').onclick = async () => {
    try {
      const r = await push('trace-ward', { serial: player() });
      if (r.error) throw Error(r.error);
      find('ward').innerHTML =
        `<b>House #${r.houseId} · ${esc(String(r.season))} · ${r.hour}h · ${r.fullMoon ? 'full moon' : 'other moon phase'}</b>` +
        (r.rules
          .map(
            (rule) =>
              `<article>${esc(rule.name)} · ${rule.active ? 'active' : 'inactive'} · ${esc(String(rule.reason))}<br>${rule.branches.map((b) => (b.ok ? '✓ ' : '✕ ') + esc(b.label)).join(' → ')}</article>`,
          )
          .join('') || 'No rules on this house.') +
        r.activity
          .map((a) => `<small>${new Date(a.at).toLocaleTimeString()} · ${esc(String(a.signal))}</small>`)
          .join('');
    } catch (error) {
      find('ward').textContent = error.message;
    }
  };
  find('save').onclick = save;
  find('load').onclick = () => {
    const s = scenes[find('scenes').value];
    find('name').value = s.name;
    load(s.input);
    previous = s.baseline;
    note('Restored local scene.');
  };
  find('reset').onclick = () => {
    previous = null;
    load(example);
    note('Example restored.');
  };
  find('export').onclick = () => {
    const code =
      "import assert from 'node:assert/strict';\nimport {runScriptTrial} from './apps/server/src/lab/script-run.js';\nconst result=await runScriptTrial(" +
      JSON.stringify(current.input) +
      ',process.argv[2]);\nassert.equal(result.digest,' +
      JSON.stringify(current.digest) +
      ');\n';
    const link = document.createElement('a');
    link.download = 'nodeuo-encounter.mjs';
    link.href = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  find('board').onclick = (e) => {
    const p = Number(e.target.dataset.cell);
    if (p % 17 >= 5 && p % 17 <= 11) {
      if (walls.has(p)) walls.delete(p);
      else if (walls.size < 100) walls.add(p);
      dirty();
    }
  };
  find('slider').oninput = () => {
    stop();
    draw();
  };
  find('play').onclick = () => {
    if (timer) return stop();
    if (+find('slider').value >= +find('slider').max) find('slider').value = 0;
    find('play').textContent = 'Pause';
    timer = setInterval(() => {
      find('slider').stepUp();
      draw();
      if (+find('slider').value >= +find('slider').max) stop();
    }, 125);
  };
  find('groups').oninput = find('seed').oninput = dirty;
  find('add').onclick = () => {
    group({ side: 1, kind: 'orc', count: 1 });
    dirty();
  };
  list();
  load(example);
}
