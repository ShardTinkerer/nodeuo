const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];
const notes = ['Fresh leaves & wildflowers', 'Sun-baked paths', 'Copper woodland', 'Snow & rime'];
const field = (key, label, value, min, max) =>
  `<label>${label}<input name="${key}" type="number" required min="${min}" max="${max}" value="${value}"></label>`;
const zone = (r) => `<div class="dir-zone">
${field('map', 'Facet', r.map, 0, 5)}${field('x', 'East', r.x, 0, 7167)}${field('y', 'South', r.y, 0, 4095)}
${field('radius', 'Radius', r.radius, 1, 1024)}
<label>Climate<select name="season">${['Unchanged', ...seasons].map((s, i) => `<option value="${i - 1}" ${r.season === i - 1 ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
<button type="button" data-remove>Remove</button></div>`;

export function calendarEditor({ host, call, handle, setDirty, notify }) {
  const $ = (s) => host.querySelector(s);
  host.innerHTML = `<div class="dir-box score">
    <div class="dir-row"><h2>Seasons & wildlife</h2><span class="dir-spacer"></span>
    <select aria-label="Calendar destination" data-destination><option value="lab">GM Land</option><option value="main">Main shard</option></select>
    <button data-read-calendar>Read settings</button></div>
    <p>The cycle follows server time on Felucca and Trammel. The final fifth blends into the next season. Other facets keep their colours unless a zone applies.</p>
    <form data-season-form></form><p data-status role="status"></p></div>`;
  const form = $('form'),
    target = $('[data-destination]');
  let dirty = false,
    server = 'lab';
  const mark = (x) => {
    dirty = x;
    setDirty(x);
  };
  function render(c) {
    const start = c?.start ?? 0;
    form.innerHTML = `<fieldset>
      <legend>First season</legend><div class="dir-seasons">
      ${seasons.map((s, i) => `<label><input type="radio" name="start" value="${i}" ${i === start ? 'checked' : ''}><strong>${s}</strong><span>${notes[i]}</span></label>`).join('')}</div>
      <div class="dir-row">${field('minutes', 'Minutes per season', c ? c.durationMs / 60000 : 1440, 1, 525600)}
      <label><input type="checkbox" name="restart"> Restart the cycle on apply</label>
      <label><input type="checkbox" name="fauna" ${c?.fauna ? 'checked' : ''}> Wildlife & caravan escorts</label></div>
      <p>Changing duration or first season restarts the cycle. Wildlife appears only near visitors. Standard UO clients can see the animals too.</p>
      <div class="dir-row"><h3>Local climates</h3><button data-add-zone type="button">+ Add zone</button></div>
      <p>First circle wins. Choose Unchanged to protect the original colours.</p><div data-zones>${(c?.regions ?? []).map(zone).join('')}</div>
      <div class="dir-row dir-action"><button data-apply type="submit">${server === 'lab' ? 'Apply in GM Land' : 'Apply live…'}</button>
      <button data-disable type="button">Disable cycle & wildlife</button></div></fieldset>`;
    mark(false);
  }
  function payload() {
    const f = form.elements;
    return {
      start: +f.start.value,
      minutes: f.minutes.valueAsNumber,
      fauna: f.fauna.checked,
      restart: f.restart.checked,
      regions: [...form.querySelectorAll('.dir-zone')].map((row) =>
        Object.fromEntries([...row.querySelectorAll('[name]')].map((input) => [input.name, +input.value])),
      ),
    };
  }
  async function send(op, calendar) {
    const live = server === 'main',
      input = { target: server, op, calendar };
    if (op === 'set' && live) {
      input.confirm = window.prompt('Update the main shard? Type APPLY CALENDAR to confirm.');
      if (input.confirm !== 'APPLY CALENDAR') return;
    }
    const read = $('[data-read-calendar]');
    read.disabled = target.disabled = $('fieldset').disabled = true;
    try {
      const data = await call('POST', '/api/gm-land/calendar', input);
      render(data.calendar);
      notify(
        (live ? 'Main shard' : 'GM Land') +
          (data.calendar
            ? ' · Cycle started ' + new Date(data.calendar.epoch).toLocaleString()
            : ' · Disabled'),
      );
    } finally {
      read.disabled = target.disabled = $('fieldset').disabled = false;
    }
  }
  target.onchange = handle(async () => {
    if (dirty && !window.confirm('Discard these edits and read another server?')) {
      target.value = server;
      return;
    }
    server = target.value;
    render(null);
    form.hidden = true;
    await send('read');
    form.hidden = false;
  });
  $('[data-read-calendar]').onclick = handle(async () => {
    if (dirty && !window.confirm('Discard edits and read the calendar?')) return;
    await send('read');
    form.hidden = false;
  });
  form.oninput = () => mark(true);
  form.onsubmit = handle(async (e) => {
    e.preventDefault();
    await send('set', payload());
  });
  form.onclick = handle(async (e) => {
    if (e.target.matches('[data-add-zone]')) {
      if ($('[data-zones]').childElementCount >= 24) return notify('Use at most 24 zones.', true);
      $('[data-zones]').insertAdjacentHTML(
        'beforeend',
        zone({ map: 1, x: 5760, y: 1152, radius: 36, season: 3 }),
      );
      mark(true);
    }
    if (e.target.matches('[data-remove]')) {
      e.target.closest('.dir-zone').remove();
      mark(true);
    }
    if (e.target.matches('[data-disable]') && window.confirm('Disable seasons, zones and wildlife?'))
      await send('set', null);
  });
  render(null);
  form.hidden = true;
  $('[data-read-calendar]').click();
}
